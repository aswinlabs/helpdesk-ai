import { gzipSync } from "node:zlib";
import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { requireAuth } from "../src/middleware/auth.js";
import { User } from "../src/models/User.js";
import { assertSafeTestDatabase, testConfig } from "./setup.js";

const app = createApp({ config: testConfig });

describe("Session revocation", () => {
  const password = "session-test-password";
  const protectedPaths = ["/auth/me", "/chat/history"];

  async function login(email: string) {
    const response = await request(app).post("/auth/login").send({ email, password }).expect(200);
    return response.get("Set-Cookie")![0].split(";")[0];
  }

  async function createSession(email: string) {
    const signup = await request(app).post("/auth/signup").send({ email, password }).expect(201);
    return { cookie: await login(email), user: signup.body.user };
  }

  async function expectLogout(cookie?: string) {
    const logout = request(app).post("/auth/logout");
    if (cookie) logout.set("Cookie", cookie);
    const response = await logout.expect(200, { ok: true });
    expect(response.get("Set-Cookie")?.[0]).toMatch(/^token=;.*Expires=Thu, 01 Jan 1970/);
  }

  it("(b) rejects the same login token on both routes after logout", async () => {
    const email = "revoked@example.com";
    const { cookie } = await createSession(email);
    for (const path of protectedPaths) await request(app).get(path).set("Cookie", cookie).expect(200);

    await expectLogout(cookie);
    for (const path of protectedPaths) {
      expect.soft((await request(app).get(path).set("Cookie", cookie)).status, path).toBe(401);
    }

    const renewed = await login(email);
    for (const path of protectedPaths) {
      await request(app).get(path).set("Cookie", renewed).expect(200);
      expect.soft((await request(app).get(path).set("Cookie", cookie)).status, path).toBe(401);
    }

    await expectLogout(cookie);
    await request(app).get("/auth/me").set("Cookie", renewed).expect(200);
  });

  it("(e) revokes user A while preserving user B's session", async () => {
    const a = await createSession("logout-a@example.com");
    const b = await createSession("logout-b@example.com");
    await expectLogout(a.cookie);

    for (const path of protectedPaths) {
      expect.soft((await request(app).get(path).set("Cookie", a.cookie)).status, path).toBe(401);
      await request(app).get(path).set("Cookie", b.cookie).expect(200);
    }
  });

  it("clears the cookie for missing and invalid tokens", async () => {
    await expectLogout();
    await expectLogout("token=invalid");
  });

  it("accepts and revokes a legacy version-zero session", async () => {
    const email = "legacy-session@example.com";
    const { user } = await createSession(email);
    await User.collection.updateOne({ email }, { $unset: { tokenVersion: "" } });
    const legacyToken = jwt.sign({ sub: user.id }, testConfig.JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
    const cookie = `token=${legacyToken}`;
    await request(app).get("/auth/me").set("Cookie", cookie).expect(200);
    await expectLogout(cookie);
    await request(app).get("/auth/me").set("Cookie", cookie).expect(401);
    expect((await User.findOne({ email }))?.tokenVersion).toBe(1);
  });

  it("passes a user without a password hash and preserves the public user payload", async () => {
    const { cookie, user } = await createSession("session-projection@example.com");
    const probe = express();
    const authenticatedUser = vi.fn();
    probe.use(cookieParser(), requireAuth(testConfig.JWT_SECRET), (req, res) => {
      authenticatedUser(req.user);
      res.sendStatus(204);
    });
    await request(probe).get("/").set("Cookie", cookie).expect(204);
    expect(authenticatedUser).toHaveBeenCalledWith(expect.objectContaining({ email: user.email }));
    expect(authenticatedUser.mock.calls[0][0].toObject()).not.toHaveProperty("passwordHash");
    await request(app).get("/auth/me").set("Cookie", cookie).expect(200, { user });

    const lookup = vi.spyOn(User.collection, "findOne");
    try {
      await request(app).get("/chat/history").set("Cookie", cookie).expect(200);
      expect(lookup).toHaveBeenCalledTimes(1);
      expect(lookup.mock.calls[0][1]?.projection).toMatchObject({ passwordHash: 0 });
    } finally {
      lookup.mockRestore();
    }
  });

  it("keeps a session retryable when the logout update fails", async () => {
    const { cookie } = await createSession("retry-logout@example.com");
    const update = vi.spyOn(User, "updateOne").mockRejectedValueOnce(new Error("fixture-sensitive-reason"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await request(app).post("/auth/logout").set("Cookie", cookie).expect(500, {
        error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
      });
      expect(response.get("Set-Cookie")).toBeUndefined();
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toContain("fixture-sensitive-reason");
      expect(JSON.stringify(log.mock.calls)).not.toContain(cookie);
      await request(app).get("/auth/me").set("Cookie", cookie).expect(200);
    } finally {
      update.mockRestore();
      log.mockRestore();
    }
  });
});

describe("Health & Auth P0", () => {
  it("GET /health returns 200 with aiConfigured and db status", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ok",
      aiConfigured: false,
      db: "connected",
    });
  });

  it("Test 1: signup and login return safe user data and HttpOnly cookies", async () => {
    const agent = request.agent(app);

    const signup = await agent
      .post("/auth/signup")
      .send({ email: "Alice@Example.com", password: "password123" });

    expect(signup.status).toBe(201);
    expect(signup.headers["cache-control"]).toBe("no-store");
    expect(signup.body.user).toMatchObject({ email: "alice@example.com" });
    expect(signup.body.user.id).toBeTypeOf("string");
    expect(signup.body.user.passwordHash).toBeUndefined();
    expect(signup.headers["set-cookie"]?.[0]).toContain("HttpOnly");

    const me = await agent.get("/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ email: "alice@example.com" });
    expect(me.body.user.passwordHash).toBeUndefined();

    const logout = await agent.post("/auth/logout");
    expect(logout.status).toBe(200);

    const meAfterLogout = await agent.get("/auth/me");
    expect(meAfterLogout.status).toBe(401);

    const login = await agent
      .post("/auth/login")
      .send({ email: "alice@example.com", password: "password123" });
    expect(login.status).toBe(200);
    expect(login.headers["set-cookie"]?.[0]).toContain("HttpOnly");
    expect(login.body.user).toMatchObject({ email: "alice@example.com" });
    expect(login.body.user.passwordHash).toBeUndefined();
  });

  it("Test 2: duplicate email signup returns 409 EMAIL_TAKEN", async () => {
    const first = await request(app)
      .post("/auth/signup")
      .send({ email: "dup@example.com", password: "password123" });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post("/auth/signup")
      .send({ email: "DUP@example.com", password: "password123" });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("EMAIL_TAKEN");
  });

  it.each([
    ["http://localhost:5173", false],
    ["https://localhost:5173", true],
  ])("sets the session cookie flags for APP_ORIGIN=%s", async (APP_ORIGIN, secure) => {
    const originApp = createApp({ config: { ...testConfig, APP_ORIGIN } });
    const res = await request(originApp).post("/auth/signup").send({
      email: "cookie-flags@example.com",
      password: "password123",
    }).expect(201);

    const attributes = res.get("Set-Cookie")?.[0]?.split("; ").slice(1);
    expect(attributes).toContain("HttpOnly");
    expect(attributes).toContain("SameSite=Lax");
    expect(attributes?.includes("Secure")).toBe(secure);
  });

  it("Test 3: wrong credentials return identical 401 responses", async () => {
    const signup = await request(app)
      .post("/auth/signup")
      .send({ email: "bob@example.com", password: "correct-password" });
    expect(signup.status).toBe(201);

    const wrongPass = await request(app)
      .post("/auth/login")
      .send({ email: "bob@example.com", password: "wrong-password" });
    expect(wrongPass.status).toBe(401);

    const compare = vi.spyOn(bcrypt, "compare");
    try {
      const missingUser = await request(app)
        .post("/auth/login")
        .send({ email: "nobody@example.com", password: "wrong-password" });
      expect(missingUser.status).toBe(401);
      expect(wrongPass.body).toEqual(missingUser.body);
      expect(compare).toHaveBeenCalledTimes(1);
    } finally {
      compare.mockRestore();
    }
  });

  it("Test 4: missing, garbage, tampered, expired, HS512, and deleted-user JWTs return 401", async () => {
    const signup = await request(app)
      .post("/auth/signup")
      .send({ email: "jwt@example.com", password: "password123" });
    const userId = signup.body.user.id as string;

    const noCookie = await request(app).get("/auth/me");
    expect(noCookie.status).toBe(401);

    const badCookie = await request(app)
      .get("/auth/me")
      .set("Cookie", "token=not-a-valid-jwt");
    expect(badCookie.status).toBe(401);

    const validToken = jwt.sign({ sub: userId }, testConfig.JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
    const valid = await request(app).get("/auth/me").set("Cookie", `token=${validToken}`);
    expect(valid.status).toBe(200);
    const tampered = await request(app)
      .get("/auth/me")
      .set("Cookie", `token=${validToken.slice(0, -4)}xxxx`);
    expect(tampered.status).toBe(401);

    const expiredToken = jwt.sign({ sub: userId }, testConfig.JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: -10,
    });
    const expired = await request(app)
      .get("/auth/me")
      .set("Cookie", `token=${expiredToken}`);
    expect(expired.status).toBe(401);

    const hs512Token = jwt.sign({ sub: userId }, testConfig.JWT_SECRET, {
      algorithm: "HS512",
      expiresIn: "1h",
    });
    const wrongAlg = await request(app)
      .get("/auth/me")
      .set("Cookie", `token=${hs512Token}`);
    expect(wrongAlg.status).toBe(401);

    await User.deleteOne({ _id: userId });
    const deletedUser = await request(app)
      .get("/auth/me")
      .set("Cookie", `token=${validToken}`);
    expect(deletedUser.status).toBe(401);
  });

  it("Test 12: disallowed Origin on POST returns 403 and includes no-store", async () => {
    const blocked = await request(app)
      .post("/auth/login")
      .set("Host", "localhost:3000")
      .set("Origin", "https://evil.example")
      .send({ email: "bob@example.com", password: "password123" });
    expect(blocked.status).toBe(403);
    expect(blocked.headers["cache-control"]).toBe("no-store");
    expect(blocked.body.error.code).toBe("FORBIDDEN");

    const differentOrigin = await request(app)
      .post("/auth/login")
      .set("Host", "127.0.0.1:3000")
      .set("Origin", "http://127.0.0.1:3000")
      .send({ email: "bob@example.com", password: "password123" });
    expect(differentOrigin.status).toBe(403);
    expect(differentOrigin.body.error.code).toBe("FORBIDDEN");

    const viteAllowed = await request(app)
      .post("/auth/login")
      .set("Host", "localhost:3000")
      .set("Origin", "http://localhost:5173")
      .send({ email: "bob@example.com", password: "password123" });
    expect(viteAllowed.status).toBe(401);
  });

  it.each(["ftp://localhost:5173", "http://localhost:5173/a"])(
    "rejects an invalid Origin even when its host matches APP_ORIGIN (%s)",
    async (origin) => {
      const res = await request(app).post("/auth/logout").set("Origin", origin);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
  );

  it("Config & validation guards: _test DB guard, HTTPS case-insensitivity, email max length, and 415 body error", async () => {
    expect(() =>
      parseEnv({
        ...process.env,
        NODE_ENV: "test",
        MONGODB_URI: "mongodb://127.0.0.1:27017/support",
      })
    ).toThrow(/\_test/);

    expect(() =>
      parseEnv({
        ...process.env,
        APP_ORIGIN: "HTTPS://example.com",
        JWT_SECRET: "dev-only-secret-change-me-at-least-32-chars",
      })
    ).toThrow();

    const longEmail = `${"a".repeat(250)}@example.com`;
    const tooLong = await request(app)
      .post("/auth/signup")
      .send({ email: longEmail, password: "password123" });
    expect(tooLong.status).toBe(400);
    expect(tooLong.headers["cache-control"]).toBe("no-store");

    const badCharset = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json; charset=latin1")
      .send('{"email":"a@b.com","password":"password123"}');
    expect(badCharset.status).toBe(415);
    expect(badCharset.headers["cache-control"]).toBe("no-store");

    const compressedBody = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "gzip")
      .send("not-actually-gzipped");
    expect(compressedBody.status).toBe(415);
    expect(compressedBody.headers["cache-control"]).toBe("no-store");

    const unsupportedEncoding = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "unknown-enc")
      .send('{"email":"a@b.com","password":"password123"}');
    expect(unsupportedEncoding.status).toBe(415);
    expect(unsupportedEncoding.headers["cache-control"]).toBe("no-store");
  });

  it("only permits setup cleanup for the configured UUID database using mongodb://", () => {
    const name = "helpdesk_11111111-1111-4111-8111-111111111111_test";
    const local = new URL(`mongodb://127.0.0.1:27017/${name}`);
    expect(() => assertSafeTestDatabase(local, name)).not.toThrow();
    expect(() => assertSafeTestDatabase(local, "helpdesk_test")).toThrow("Unsafe test database");
    expect(() => assertSafeTestDatabase(local, name.replaceAll("1", "2"))).toThrow("Unsafe test database");
    expect(() => assertSafeTestDatabase(new URL("mongodb://127.0.0.1/helpdesk_test"), "helpdesk_test"))
      .toThrow("Unsafe test database");
    expect(() => assertSafeTestDatabase(new URL(`mongodb+srv://disabled.example/${name}`), name))
      .toThrow("Unsafe test database");
  });

  it("compressed request bodies are refused with 415", async () => {
    const res = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "gzip")
      .serialize((body) => body as unknown as string)
      .send(gzipSync('{"email":"a@b.com","password":"password123"}') as unknown as object);
    expect(res.status).toBe(415);
  });

  it("accepts JSON just below 64 KiB and rejects it just above", async () => {
    const limit = 64 * 1024;
    const body = { email: "body-size@example.com", password: "password123", padding: "" };
    const baseSize = Buffer.byteLength(JSON.stringify(body));
    const signup = (bytes: number) => request(app).post("/auth/signup").type("json")
      .send(JSON.stringify({ ...body, padding: "a".repeat(bytes - baseSize) }));

    await signup(limit - 1).expect(201);
    const oversized = await signup(limit + 1).expect(413);
    expect(oversized.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("validates origin, port, provider timeout, and JWT duration bounds", () => {
    const parse = (overrides: NodeJS.ProcessEnv) => parseEnv({ ...process.env, ...overrides });

    expect(() => parse({ APP_ORIGIN: "invalid-origin" })).toThrow(/Invalid environment configuration:.*APP_ORIGIN/);
    expect(() => parse({ APP_ORIGIN: "ftp://example.com" })).toThrow(/APP_ORIGIN/);
    expect(parse({ PORT: "1", AI_TIMEOUT_MS: "1000" })).toMatchObject({ PORT: 1, AI_TIMEOUT_MS: 1000 });
    expect(parse({ PORT: "65535", AI_TIMEOUT_MS: "120000" })).toMatchObject({ PORT: 65535, AI_TIMEOUT_MS: 120000 });
    expect(() => parse({ PORT: "65536" })).toThrow(/PORT/);
    expect(() => parse({ PORT: "0" })).toThrow(/PORT/);
    expect(() => parse({ AI_TIMEOUT_MS: "999" })).toThrow(/AI_TIMEOUT_MS/);
    expect(() => parse({ AI_TIMEOUT_MS: "120001" })).toThrow(/AI_TIMEOUT_MS/);
    expect(() => parse({ JWT_EXPIRES_IN: "9007199254741s" })).toThrow(/JWT_EXPIRES_IN.*safe integer/);
    expect(parse({ JWT_EXPIRES_IN: "30m" }).JWT_TTL_MS).toBe(1800000);
  });

  it("requires a query-free HTTPS provider URL or loopback HTTP", () => {
    const parse = (AI_BASE_URL: string) => parseEnv({ ...process.env, AI_BASE_URL }).AI_BASE_URL;
    expect(() => parse("http://example.com/v1")).toThrow(/AI_BASE_URL/);
    expect(() => parse("https://example.com/v1?key=value")).toThrow(/AI_BASE_URL/);
    expect(() => parse("https://example.com/v1#")).toThrow(/AI_BASE_URL/);
    expect(parse("https://example.com/v1")).toBe("https://example.com/v1");
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) expect(parse(`http://${host}:8080/v1`)).toBe(`http://${host}:8080/v1`);
  });
});

describe("Auth Unicode validation", () => {
  it.each(["pass\uD800word", "pass\u009Bword", "pass\u202Eword", "pass\nword"])(
    "rejects malformed or control characters in a new password (case %#)",
    async (password) => {
      const email = "unicode-signup@example.com";
      await request(app).post("/auth/signup").send({ email, password }).expect(400, {
        error: {
          code: "VALIDATION_ERROR",
          message: "Password must contain well-formed Unicode without control characters",
        },
      });
      expect(await User.exists({ email })).toBeNull();
    },
  );

  it("rejects embedded controls in email and preserves valid password bytes", async () => {
    const email = "unicode-password@example.com";
    const password = " pass👩‍💻word ";
    await request(app).post("/auth/signup")
      .send({ email: "unicode\u202E-password@example.com", password }).expect(400);
    await request(app).post("/auth/signup").send({ email, password }).expect(201);
    await request(app).post("/auth/login").send({ email, password }).expect(200);
    await request(app).post("/auth/login").send({ email, password: password.trim() }).expect(401);
  });

  it("logs in an existing account whose password predates stricter signup validation", async () => {
    const email = "login-unicode@example.com";
    const password = "pass\u202Eword";
    await User.create({ email, passwordHash: await bcrypt.hash(password, 4) });

    await request(app).post("/auth/login").send({ email, password }).expect(200);
    await request(app).post("/auth/login").send({ email, password: "password" }).expect(401);
  });
});

describe("Auth rate limit proxy IP verification", () => {
  it("isolates rate-limit buckets per verified X-Real-Client-IP and ignores unverified headers", async () => {
    const secret = "test-proxy-secret-value";
    const proxyApp = createApp({
      config: { ...testConfig, PROXY_CLIENT_IP_SECRET: secret },
    });

    const firstIp = await request(proxyApp)
      .post("/auth/signup")
      .set("X-Proxy-Secret", secret)
      .set("X-Real-Client-IP", "203.0.113.10")
      .send({})
      .expect(400);
    expect(firstIp.get("RateLimit-Remaining")).toBe("99");

    const secondIp = await request(proxyApp)
      .post("/auth/signup")
      .set("X-Proxy-Secret", secret)
      .set("X-Real-Client-IP", "2001:db8::1")
      .send({})
      .expect(400);
    expect(secondIp.get("RateLimit-Remaining")).toBe("99");

    const spoofedFirst = await request(proxyApp)
      .post("/auth/signup")
      .set("X-Proxy-Secret", "wrong-secret")
      .set("X-Real-Client-IP", "198.51.100.1")
      .send({})
      .expect(400);
    expect(spoofedFirst.get("RateLimit-Remaining")).toBe("99");

    const spoofedSecond = await request(proxyApp)
      .post("/auth/signup")
      .set("X-Real-Client-IP", "198.51.100.2")
      .send({})
      .expect(400);
    expect(spoofedSecond.get("RateLimit-Remaining")).toBe("98");

    const invalidIp = await request(proxyApp)
      .post("/auth/signup")
      .set("X-Proxy-Secret", secret)
      .set("X-Real-Client-IP", "not-an-ip")
      .send({})
      .expect(400);
    expect(invalidIp.get("RateLimit-Remaining")).toBe("97");
  });
});

import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { User } from "../src/models/User.js";
import { testConfig } from "./setup.js";

const app = createApp({ config: testConfig });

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

  it("Test 3: wrong credentials return identical 401 responses", async () => {
    await request(app)
      .post("/auth/signup")
      .send({ email: "bob@example.com", password: "correct-password" });

    const wrongPass = await request(app)
      .post("/auth/login")
      .send({ email: "bob@example.com", password: "wrong-password" });
    expect(wrongPass.status).toBe(401);

    const missingUser = await request(app)
      .post("/auth/login")
      .send({ email: "nobody@example.com", password: "wrong-password" });
    expect(missingUser.status).toBe(401);
    expect(wrongPass.body).toEqual(missingUser.body);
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

    const allowed = await request(app)
      .post("/auth/login")
      .set("Host", "127.0.0.1:3000")
      .set("Origin", "http://127.0.0.1:3000")
      .send({ email: "bob@example.com", password: "password123" });
    expect(allowed.status).toBe(401);

    const viteAllowed = await request(app)
      .post("/auth/login")
      .set("Host", "localhost:3000")
      .set("Origin", "http://localhost:5173")
      .send({ email: "bob@example.com", password: "password123" });
    expect(viteAllowed.status).toBe(401);
  });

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
    expect(compressedBody.status).toBe(400);
    expect(compressedBody.headers["cache-control"]).toBe("no-store");

    const unsupportedEncoding = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "unknown-enc")
      .send('{"email":"a@b.com","password":"password123"}');
    expect(unsupportedEncoding.status).toBe(415);
    expect(unsupportedEncoding.headers["cache-control"]).toBe("no-store");
  });

  it("Timing equalization: unknown email and wrong password return identical 401 bodies and comparable timing", async () => {
    await request(app)
      .post("/auth/signup")
      .send({ email: "timing@example.com", password: "correct-password" });

    // Warm up dummyHashPromise and connection before timing
    const warmupWrong = await request(app)
      .post("/auth/login")
      .send({ email: "timing@example.com", password: "wrong-password" });
    const warmupUnknown = await request(app)
      .post("/auth/login")
      .send({ email: "unknown-timing@example.com", password: "wrong-password" });

    expect(warmupWrong.status).toBe(401);
    expect(warmupUnknown.status).toBe(401);
    expect(warmupUnknown.body).toEqual(warmupWrong.body);

    const median = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)];
    };

    const runs = 7;
    const wrongTimes: number[] = [];
    const unknownTimes: number[] = [];

    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      const res = await request(app)
        .post("/auth/login")
        .send({ email: "timing@example.com", password: "wrong-password" });
      wrongTimes.push(performance.now() - t0);
      expect(res.status).toBe(401);
    }

    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      const res = await request(app)
        .post("/auth/login")
        .send({ email: "unknown-timing@example.com", password: "wrong-password" });
      unknownTimes.push(performance.now() - t0);
      expect(res.status).toBe(401);
    }

    expect(median(unknownTimes)).toBeGreaterThanOrEqual(median(wrongTimes) * 0.5);
  });
});

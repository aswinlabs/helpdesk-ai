import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";
import { loadKb } from "../src/prompts/systemPrompt.js";

// Linux lists directory entries in name order already; reverse them so the loader's own sort is tested.
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const readdirSync = (path: string, options: { withFileTypes: true }) => fs.readdirSync(path, options).reverse();
  return { ...fs, readdirSync };
});

it.each([
  ["missing", undefined, /ENOENT.*kb/],
  ["empty", " \n", /KB folder contains no Markdown content/],
  ["oversized", "x".repeat(5001), /KB exceeds 5000 characters/],
  ["missing approved evidence", "# Store\n\nSome unrelated content", /Missing KB evidence section/],
  ["missing JWT secret", "x", /JWT_SECRET/, { JWT_SECRET: undefined }],
  ["production whitespace-only JWT secret", "x", /JWT_SECRET must be at least 32 characters/, {
    NODE_ENV: "production",
    JWT_SECRET: " ".repeat(32),
    MONGODB_URI: "mongodb://127.0.0.1:1/helpdesk_test",
  }],
    ["production dev JWT placeholder", "x", /JWT_SECRET.*dev default/, {
      NODE_ENV: "production",
      APP_ORIGIN: "http://localhost:5173",
      JWT_SECRET: "dev-only-secret-change-me-at-least-32-chars",
      MONGODB_URI: "mongodb://127.0.0.1:1/helpdesk_test",
    }],
  ["production non-loopback HTTP APP_ORIGIN", "x", /APP_ORIGIN must use HTTPS in production/, {
    NODE_ENV: "production",
    APP_ORIGIN: "http://example.com",
    MONGODB_URI: "mongodb://127.0.0.1:1/helpdesk_test",
  }],
  ["invalid JWT duration", "x", /JWT_EXPIRES_IN must use a duration/, { JWT_EXPIRES_IN: "forever" }],
  ["invalid test database", "x", /Test database name must end/, {
    MONGODB_URI: "mongodb://127.0.0.1:27017/fixture-db-marker",
  }],
] as const)("fails before serving with %s", (_name, fixture, error, overrides) => {
  const root = mkdtempSync(join(tmpdir(), "helpdesk-startup-"));
  try {
    cpSync(new URL("../src/", import.meta.url), join(root, "src"), { recursive: true });
    symlinkSync(fileURLToPath(new URL("../node_modules/", import.meta.url)), join(root, "node_modules"), "dir");
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    if (fixture !== undefined) {
      mkdirSync(join(root, "kb"));
      writeFileSync(join(root, "kb", "fixture.md"), fixture);
    }

    const result = spawnSync(process.execPath, ["--import", "tsx", "src/server.ts"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, ...overrides },
      timeout: 5000,
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(error);
    expect(result.stderr).not.toContain("fixture-db-marker");
    expect(result.stdout).toBe("");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("exits on an unhandled rejection without logging its reason", () => {
  const result = spawnSync(process.execPath, [
    "--import", "tsx", "--input-type=module", "--eval",
    "await import('./src/server.ts'); Promise.reject(new Error('synthetic-rejection-marker'));",
  ], {
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
    env: { ...process.env, MONGODB_URI: "mongodb://127.0.0.1:1/helpdesk_test", AI_API_KEY: "" },
    timeout: 5000,
  });
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Unhandled promise rejection");
  expect(result.stderr).not.toContain("synthetic-rejection-marker");
});

it.each([
  ["sorted with headings and without keywords", {
    "z.md": "# Z\n\n## Last",
    "a.md": "# A\nKeywords: fixture\n\n## First",
  }, "# A\n\n## First\n\n# Z\n\n## Last"],
  ["empty", { "blank.md": " \n" }, /KB folder contains no Markdown content/],
  ["oversized", { "large.md": "x".repeat(5001) }, /KB exceeds 5000 characters/],
] as const)("loads a fixture directory that is %s", (_name, files, expected) => {
  const directory = mkdtempSync(join(tmpdir(), "helpdesk-kb-"));
  try {
    for (const [file, contents] of Object.entries(files)) {
      writeFileSync(join(directory, file), contents);
    }
    if (typeof expected === "string") {
      expect(loadKb(directory)).toBe(expected);
    } else {
      expect(() => loadKb(directory)).toThrow(expected);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

import path from "node:path";

import { describe, expect, it } from "vitest";

import { EnvError, parseEnv } from "./env";

const valid = {
  DOSSIER_SECRET: "a".repeat(32),
  DATABASE_URL: "postgresql://postgres:postgres@db:5432/dossier",
};

function problems(source: Record<string, string | undefined>): string[] {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvError) return error.problems;
    throw error;
  }
  throw new Error("Expected parseEnv to throw");
}

describe("parseEnv", () => {
  it("accepts the required variables and fills in defaults", () => {
    expect(parseEnv(valid)).toEqual({ ...valid, DOSSIER_DATA_DIR: "/data" });
  });

  it("reads the optional variables", () => {
    const env = parseEnv({
      ...valid,
      DOSSIER_DATA_DIR: "/srv/dossier",
      HUNT_SMTP_URL: "smtps://user:password@smtp.example.org:465",
      HUNT_MAIL_FROM: " hunt@example.org ",
      DOSSIER_PUBLIC_URL: "https://jobs.example.org/",
      DOSSIER_JOBS_TEST_BASE_URL: "http://localhost:3998",
      HUNT_ALLOW_LOCAL_AI: "1",
    });
    expect(env).toMatchObject({
      DOSSIER_DATA_DIR: "/srv/dossier",
      HUNT_SMTP_URL: "smtps://user:password@smtp.example.org:465",
      HUNT_MAIL_FROM: "hunt@example.org",
      DOSSIER_PUBLIC_URL: "https://jobs.example.org",
      DOSSIER_JOBS_TEST_BASE_URL: "http://localhost:3998",
      HUNT_ALLOW_LOCAL_AI: "1",
    });
  });

  it("wants a public address for the links in hunt's mail, over http or https", () => {
    expect(problems({ ...valid, HUNT_SMTP_URL: "smtp://smtp.example.org" })).toEqual(["DOSSIER_PUBLIC_URL must be set with HUNT_SMTP_URL, for the links in hunt's mail."]);
    expect(problems({ ...valid, DOSSIER_PUBLIC_URL: "ftp://example.org" })).toEqual(["DOSSIER_PUBLIC_URL must be an http:// or https:// URL."]);
    expect(problems({ ...valid, DOSSIER_JOBS_TEST_BASE_URL: "ftp://example.org" })).toEqual(["DOSSIER_JOBS_TEST_BASE_URL must be an http:// or https:// URL."]);
  });

  it("resolves a relative data directory", () => {
    const env = parseEnv({ ...valid, DOSSIER_DATA_DIR: "./data" });
    expect(env.DOSSIER_DATA_DIR).toBe(path.resolve("data"));
  });

  it("treats empty values as unset", () => {
    const env = parseEnv({ ...valid, HUNT_SMTP_URL: "", DOSSIER_DATA_DIR: " " });
    expect(env.HUNT_SMTP_URL).toBeUndefined();
    expect(env.DOSSIER_DATA_DIR).toBe("/data");
  });

  it("names every missing required variable", () => {
    expect(problems({})).toEqual([
      expect.stringMatching(/^DOSSIER_SECRET is not set\. .*openssl rand/),
      expect.stringMatching(/^DATABASE_URL is not set\. /),
    ]);
  });

  it("takes only PostgreSQL as the database", () => {
    expect(problems({ ...valid, DATABASE_URL: "file:/data/dossier.db" })).toEqual(["DATABASE_URL must be a PostgreSQL connection string starting with postgresql://."]);
  });

  it("rejects a secret shorter than 32 characters", () => {
    expect(problems({ ...valid, DOSSIER_SECRET: "short" })).toEqual([
      expect.stringMatching(/^DOSSIER_SECRET is too short \(5 characters\)\./),
    ]);
  });

  it("never echoes secret values", () => {
    const messages = problems({
      DOSSIER_SECRET: "tiny-secret",
      DATABASE_URL: "mysql://root:db-password@db/dossier",
      HUNT_SMTP_URL: "http://user:mail-password@smtp.example.org",
    }).join("\n");
    expect(messages).not.toContain("tiny-secret");
    expect(messages).not.toContain("db-password");
    expect(messages).not.toContain("mail-password");
    expect(messages).toMatch(/DATABASE_URL must be a PostgreSQL connection string/);
    expect(messages).toMatch(/HUNT_SMTP_URL must be an smtp:\/\/ or smtps:\/\/ URL/);
  });
});

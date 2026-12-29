import { Client } from "pg";
import { expect, it, vi } from "vitest";

import { runAs } from "@/lib/current-user";
import { testDatabaseUrl, TEST_USER_ID } from "@/test/db";

import { AGENT_SCAN_LOCK_ID, isAgentScanRunning, withAgentScanLock } from "./scan-lock";

vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  return { prisma: createTestClient() };
});

it("releases scan ownership when a process connection disappears, without a stale lease", async () => {
  const oldProcess = new Client({ connectionString: testDatabaseUrl() });
  await oldProcess.connect();
  try {
    await oldProcess.query("SELECT pg_advisory_lock($1::int, hashtext($2))", [AGENT_SCAN_LOCK_ID, TEST_USER_ID]);
    let dispatched = false;
    expect(await withAgentScanLock(async () => { dispatched = true; }, testDatabaseUrl())).toBeNull();
    expect(dispatched).toBe(false);
  } finally { await oldProcess.end(); }
  expect(await withAgentScanLock(async () => "recovered", testDatabaseUrl())).toBe("recovered");
});

it("holds one person's scan only: another's goes ahead (hunt)", async () => {
  await withAgentScanLock(async () => {
    expect(await withAgentScanLock(async () => "second", testDatabaseUrl())).toBeNull();
    expect(await isAgentScanRunning()).toBe(true);
    expect(await runAs("other", () => isAgentScanRunning())).toBe(false);
    expect(await runAs("other", () => withAgentScanLock(async () => "theirs", testDatabaseUrl()))).toBe("theirs");
  }, testDatabaseUrl());
  expect(await isAgentScanRunning()).toBe(false);
});

it("also releases ownership after an unexpected evaluation failure", async () => {
  await expect(withAgentScanLock(async () => { throw new Error("interrupted"); }, testDatabaseUrl())).rejects.toThrow("interrupted");
  expect(await withAgentScanLock(async () => "next scan", testDatabaseUrl())).toBe("next scan");
});

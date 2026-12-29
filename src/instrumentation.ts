// Next.js calls register() once when a server starts, before it handles any
// request. It doesn't run during `next build`, so the build needs no secrets.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { checkEnvOnStartup } = await import("@/lib/env");
    checkEnvOnStartup();

    const { logServerError } = await import("@/lib/log");

    // A rejection nobody awaited (a forgotten .catch somewhere) is written to the log with its stack, once per process,
    // instead of the bare line Node prints. It doesn't stop the server: Next.js keeps it running either way.
    const globalForHandler = globalThis as unknown as { huntRejectionLogger?: boolean };
    if (!globalForHandler.huntRejectionLogger) {
      globalForHandler.huntRejectionLogger = true;
      process.on("unhandledRejection", (reason) => logServerError("unhandled rejection", reason));
    }

    // One step failing must not stop the ones after it: each is logged and the server carries on, so a
    // folder that can't be written (the setup code) or a bad migration never leaves the schedulers off.
    const step = async (where: string, work: () => void | Promise<void>) => {
      try {
        await work();
      } catch (error) {
        logServerError(where, error);
      }
    };

    // Recovery and the schedulers come first; what can only fail on a broken setup (the setup code, the moves of old data) comes after.
    await step("startup", async () => {
      // AI jobs left running by the previous process can't finish (E6-7).
      const { recoverInterruptedJobs } = await import("@/lib/jobs/runner");
      await recoverInterruptedJobs();
    });

    await step("startup", async () => {
      // Applications sent before 1.12 keep what they show now (#299).
      const { freezeSentApplications } = await import("@/lib/frozen-copy");
      const { forEachUser } = await import("@/lib/for-each-user");
      await forEachUser("startup", () => freezeSentApplications());
    });

    await step("job retention", async () => {
      // Finished jobs, with what they were given and wrote, are deleted after a while.
      const { startJobSweep } = await import("@/lib/jobs/retention");
      startJobSweep();
    });

    await step("agent schedule", async () => {
      // The job agent's daily run, while it's on (E16-4).
      const { startAgentSchedule } = await import("@/lib/agent/schedule");
      startAgentSchedule();
    });

    await step("follow-up mail", async () => {
      const { startNoticeSchedule } = await import("@/lib/notices");
      startNoticeSchedule();
    });

    await step("archive schedule", async () => {
      // Every hour, untouched postings move to the Archive (E22-7). Started before the moves below, which a failure there mustn't stop.
      const { startArchiveSchedule } = await import("@/lib/archive");
      startArchiveSchedule();
    });

    // No account yet, so say where to make the first one, with the setup code it asks for (owner-code.ts).
    await step("first run", async () => {
      const { hasAccounts } = await import("@/lib/auth/users");
      const { makeCode } = await import("@/lib/auth/owner-code");
      if (!(await hasAccounts())) {
        const { publicUrl } = await import("@/lib/server-mail");
        console.info(`First run: open ${publicUrl()} to make the first account. Your setup code: ${makeCode()}`);
      }
    });

    await step("job search", async () => {
      // And what past searches kept as JSON, into the positions library (E22-5).
      const { fillMatchKeys, movePastSearches } = await import("@/lib/library");
      const { forEachUser } = await import("@/lib/for-each-user");
      await forEachUser("job search", async () => {
        const moved = await movePastSearches();
        if (moved > 0) console.log(`Job search: moved ${moved} past searches' postings into Jobs.`);
        // And postings from before E22-6 get the company key a new one is compared by.
        await fillMatchKeys();
      });
    });
    await step("job agent", async () => {
      // Agent candidates kept before coverage get theirs (E32-2).
      const { fillCandidateCoverage } = await import("@/lib/agent/fill-coverage");
      // And what the job agent found before E22-8 joins them, once.
      const { moveAgentFinds } = await import("@/lib/agent/move-in");
      const { forEachUser } = await import("@/lib/for-each-user");
      await forEachUser("job agent", async () => {
        await fillCandidateCoverage();
        const agentFinds = await moveAgentFinds();
        if (agentFinds > 0) console.log(`Job agent: moved ${agentFinds} postings it found into Jobs.`);
      });
    });
  }
}

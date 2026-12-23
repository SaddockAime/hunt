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
      // A restart lifts a block on sign-ins from new browsers (#334).
      const { liftBlockOnEveryone } = await import("@/lib/auth/login-throttle");
      const { prisma } = await import("@/lib/prisma");
      await liftBlockOnEveryone(prisma);
    });

    await step("startup", async () => {
      // AI jobs left running by the previous process can't finish (E6-7).
      const { recoverInterruptedJobs } = await import("@/lib/jobs/runner");
      await recoverInterruptedJobs();
    });

    await step("startup", async () => {
      // Applications sent before 1.12 keep what they show now (#299).
      const { freezeSentApplications } = await import("@/lib/frozen-copy");
      await freezeSentApplications();
    });

    await step("job retention", async () => {
      // Finished jobs, with what they were given and wrote, are deleted after a while.
      const { startJobSweep } = await import("@/lib/jobs/retention");
      startJobSweep();
    });

    await step("backup schedule", async () => {
      // Nightly backups at 03:00, while they're switched on (E10-7).
      const { startBackupSchedule } = await import("@/lib/backup-schedule");
      startBackupSchedule();
    });

    await step("inbox schedule", async () => {
      // The inbox check, while a Google account is connected (E15-3).
      const { startInboxSchedule } = await import("@/lib/google/sync");
      startInboxSchedule();
    });

    await step("agent schedule", async () => {
      // The job agent's daily run, while it's on (E16-4).
      const { startAgentSchedule } = await import("@/lib/agent/schedule");
      startAgentSchedule();
    });

    await step("autopilot schedule", async () => {
      // hunt: autopilot's sends, every 30 seconds while it's on; a send a restart interrupted waits for the user.
      const { startAutopilotSchedule } = await import("@/lib/autopilot/schedule");
      startAutopilotSchedule();
    });

    await step("notification schedule", async () => {
      // Notifications' deliveries that are due, every minute (E26-1).
      const { startNotificationSchedule } = await import("@/lib/notifications/notify");
      startNotificationSchedule();
    });
    await step("daily notification check", async () => {
      // And the daily check at 18:00 in the user's zone: interview tomorrow, follow-ups due, a new version (E26-7).
      const { startDailyNotificationCheck } = await import("@/lib/notifications/daily");
      startDailyNotificationCheck();
    });

    await step("startups schedule", async () => {
      // Startups' daily refresh, once it was refreshed by hand and while the screen is in use (#222).
      const { startStartupsSchedule } = await import("@/lib/startups/schedule");
      startStartupsSchedule();
    });

    await step("archive schedule", async () => {
      // Every hour, untouched postings move to the Archive (E22-7). Started before the moves below, which a failure there mustn't stop.
      const { startArchiveSchedule } = await import("@/lib/archive");
      startArchiveSchedule();
    });

    // hunt: no password yet, so say where to choose it, with the setup code it asks for (owner-code.ts).
    await step("first run", async () => {
      const { passwordIsSet } = await import("@/lib/auth/password-store");
      const { makeCode } = await import("@/lib/auth/owner-code");
      const { isDesktopApp } = await import("@/lib/desktop");
      if (!isDesktopApp() && !passwordIsSet()) {
        // "||": the compose files pass an empty DOSSIER_PUBLIC_URL when it isn't set.
        const base = process.env.DOSSIER_PUBLIC_URL?.trim().replace(/\/+$/, "") || `http://localhost:${process.env.HUNT_PORT || process.env.PORT || "3000"}`;
        console.info(`First run: open ${base} to choose your password. Your setup code: ${makeCode("setup")}`);
      }
    });

    // DOSSIER_JOBS_SOURCE=arbeitsagentur: the log says what that choice means (#223).
    // And, once, the job search settings from before E22-3 move into the portals' shape.
    await step("job search", async () => {
      // The portals the user added, known from the start (E23-3).
      const { loadInstalledPortals } = await import("@/lib/portals/installed");
      await loadInstalledPortals();
    });
    await step("job search", async () => {
      const { moveJobSettings } = await import("@/lib/job-search/config");
      if (await moveJobSettings()) console.log("Job search: moved the saved source and keys into Settings → Job search's portals.");
    });
    await step("job search", async () => {
      // And what past searches kept as JSON, into the positions library (E22-5).
      const { fillMatchKeys, movePastSearches } = await import("@/lib/library");
      const moved = await movePastSearches();
      if (moved > 0) console.log(`Job search: moved ${moved} past searches' postings into Positions.`);
      // And postings from before E22-6 get the company key a new one is compared by.
      await fillMatchKeys();
    });
    await step("job agent", async () => {
      // Agent candidates kept before coverage get theirs (E32-2).
      const { fillCandidateCoverage } = await import("@/lib/agent/fill-coverage");
      await fillCandidateCoverage();
      // And what the job agent found before E22-8 joins them, once.
      const { moveAgentFinds } = await import("@/lib/agent/move-in");
      const agentFinds = await moveAgentFinds();
      if (agentFinds > 0) console.log(`Job agent: moved ${agentFinds} postings it found into Positions.`);
    });
    await step("job search", async () => {
      const { arbeitsagenturStartupNotice, loadJobSearchConfig } = await import("@/lib/job-search/config");
      const notice = arbeitsagenturStartupNotice(await loadJobSearchConfig());
      if (notice) console.log(notice);
    });

    // DOSSIER_TELEMETRY, when set, is the usage ping's answer on record (#172).
    // Then the log says what the ping sends while it's on, or how to answer
    // while nobody has.
    await step("usage ping", async () => {
      const { recordEnvChoice, usagePingNotice } = await import("@/lib/usage-ping");
      const { loadSettings } = await import("@/lib/settings-data");
      await recordEnvChoice();
      const notice = usagePingNotice(await loadSettings());
      if (notice) console.log(notice);
    });
  }
}

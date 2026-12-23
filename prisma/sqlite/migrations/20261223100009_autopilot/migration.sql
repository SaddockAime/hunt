-- CreateTable
CREATE TABLE "AutopilotSend" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "way" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "sendAt" DATETIME NOT NULL,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "reason" TEXT NOT NULL DEFAULT '',
    "report" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AutopilotSend_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "AutopilotSend_applicationId_key" ON "AutopilotSend"("applicationId");

-- CreateIndex
CREATE INDEX "AutopilotSend_status_sendAt_idx" ON "AutopilotSend"("status", "sendAt");


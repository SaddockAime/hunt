-- CreateEnum
CREATE TYPE "AutopilotStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'NEEDS_YOU', 'STOPPED');

-- CreateTable
CREATE TABLE "AutopilotSend" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "way" "ApplyWay" NOT NULL,
    "status" "AutopilotStatus" NOT NULL DEFAULT 'QUEUED',
    "sendAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "reason" TEXT NOT NULL DEFAULT '',
    "report" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutopilotSend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AutopilotSend_applicationId_key" ON "AutopilotSend"("applicationId");

-- CreateIndex
CREATE INDEX "AutopilotSend_status_sendAt_idx" ON "AutopilotSend"("status", "sendAt");

-- AddForeignKey
ALTER TABLE "AutopilotSend" ADD CONSTRAINT "AutopilotSend_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;


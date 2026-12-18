-- AlterTable
ALTER TABLE "AgentCandidate" ADD COLUMN "applyUrl" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Application" ADD COLUMN "applyEmail" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Application" ADD COLUMN "applyUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Application" ADD COLUMN "applyWay" TEXT;

-- AlterTable
ALTER TABLE "Posting" ADD COLUMN "applyUrl" TEXT NOT NULL DEFAULT '';

-- CreateEnum
CREATE TYPE "ApplyWay" AS ENUM ('EMAIL', 'SITE');

-- AlterTable
ALTER TABLE "AgentCandidate" ADD COLUMN     "applyUrl" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "applyEmail" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "applyUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "applyWay" "ApplyWay";

-- AlterTable
ALTER TABLE "Posting" ADD COLUMN     "applyUrl" TEXT NOT NULL DEFAULT '';

-- Accounts: every row that is a person's says whose it is.

-- DropIndex
DROP INDEX "AgentCandidate_dedupeKey_key";

-- DropIndex
DROP INDEX "AgentCandidate_source_externalId_key";

-- DropIndex
DROP INDEX "BlockedCompany_companyKey_key";

-- DropIndex
DROP INDEX "EmployerCheck_companyKey_key";

-- DropIndex
DROP INDEX "Language_name_key";

-- DropIndex
DROP INDEX "Posting_source_externalId_key";

-- AlterTable
ALTER TABLE "AgentCandidate" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "AgentSearch" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Answer" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "BlockedCompany" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "EmployerCheck" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Fact" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Language" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Posting" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "PostingSearch" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "ProfileField" DROP CONSTRAINT "ProfileField_pkey",
ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '',
ADD CONSTRAINT "ProfileField_pkey" PRIMARY KEY ("userId", "key");

-- AlterTable
ALTER TABLE "Setting" DROP CONSTRAINT "Setting_pkey",
ADD COLUMN     "userId" TEXT NOT NULL DEFAULT '',
ADD CONSTRAINT "Setting_pkey" PRIMARY KEY ("userId", "key");

-- AlterTable
ALTER TABLE "Theme" ADD COLUMN     "userId" TEXT;

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" CITEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "twoStep" JSONB,
    "admin" BOOLEAN NOT NULL DEFAULT false,
    "disabledAt" TIMESTAMP(3),
    "seenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invite" (
    "code" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "usesLeft" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "PasswordReset" (
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "InstallSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstallSetting_pkey" PRIMARY KEY ("key")
);

-- What was already here becomes the first account's: the admin, who chooses an
-- email and password on the first visit.
INSERT INTO "User" ("id", "email", "passwordHash", "admin")
SELECT 'owner', 'owner', '', true
WHERE EXISTS (SELECT 1 FROM "Profile") OR EXISTS (SELECT 1 FROM "Setting") OR EXISTS (SELECT 1 FROM "Application");

UPDATE "Profile" SET "userId" = 'owner';
UPDATE "ProfileField" SET "userId" = 'owner';
UPDATE "Language" SET "userId" = 'owner';
UPDATE "Fact" SET "userId" = 'owner';
UPDATE "Answer" SET "userId" = 'owner';
UPDATE "Setting" SET "userId" = 'owner';
UPDATE "Application" SET "userId" = 'owner';
UPDATE "Posting" SET "userId" = 'owner';
UPDATE "PostingSearch" SET "userId" = 'owner';
UPDATE "BlockedCompany" SET "userId" = 'owner';
UPDATE "Job" SET "userId" = 'owner';
UPDATE "AgentSearch" SET "userId" = 'owner';
UPDATE "AgentCandidate" SET "userId" = 'owner';
UPDATE "EmployerCheck" SET "userId" = 'owner';
UPDATE "Theme" SET "userId" = 'owner' WHERE NOT "builtIn";

-- Job sources are the whole copy's now.
INSERT INTO "InstallSetting" ("key", "value", "updatedAt")
SELECT "key", "value", "updatedAt" FROM "Setting" WHERE "key" IN ('portals', 'portalKeysEnc');
DELETE FROM "Setting" WHERE "key" IN ('portals', 'portalKeysEnc');

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "PasswordReset_userId_idx" ON "PasswordReset"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentCandidate_userId_source_externalId_key" ON "AgentCandidate"("userId", "source", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentCandidate_userId_dedupeKey_key" ON "AgentCandidate"("userId", "dedupeKey");

-- CreateIndex
CREATE INDEX "AgentSearch_userId_idx" ON "AgentSearch"("userId");

-- CreateIndex
CREATE INDEX "Answer_userId_idx" ON "Answer"("userId");

-- CreateIndex
CREATE INDEX "Application_userId_idx" ON "Application"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BlockedCompany_userId_companyKey_key" ON "BlockedCompany"("userId", "companyKey");

-- CreateIndex
CREATE UNIQUE INDEX "EmployerCheck_userId_companyKey_key" ON "EmployerCheck"("userId", "companyKey");

-- CreateIndex
CREATE INDEX "Fact_userId_idx" ON "Fact"("userId");

-- CreateIndex
CREATE INDEX "Job_userId_idx" ON "Job"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Language_userId_name_key" ON "Language"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Posting_userId_source_externalId_key" ON "Posting"("userId", "source", "externalId");

-- CreateIndex
CREATE INDEX "PostingSearch_userId_idx" ON "PostingSearch"("userId");

-- CreateIndex
CREATE INDEX "Profile_userId_idx" ON "Profile"("userId");

-- CreateIndex
CREATE INDEX "Theme_userId_idx" ON "Theme"("userId");

-- AddForeignKey
ALTER TABLE "Profile" ADD CONSTRAINT "Profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfileField" ADD CONSTRAINT "ProfileField_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Language" ADD CONSTRAINT "Language_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fact" ADD CONSTRAINT "Fact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Theme" ADD CONSTRAINT "Theme_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Posting" ADD CONSTRAINT "Posting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentSearch" ADD CONSTRAINT "AgentSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentCandidate" ADD CONSTRAINT "AgentCandidate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostingSearch" ADD CONSTRAINT "PostingSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployerCheck" ADD CONSTRAINT "EmployerCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BlockedCompany" ADD CONSTRAINT "BlockedCompany_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


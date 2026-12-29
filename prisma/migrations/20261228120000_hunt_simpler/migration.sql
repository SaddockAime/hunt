-- hunt no longer has the mailbox, Google, startups, autopilot, notification
-- channels, added portals or AI usage, nor sets of documents apart from
-- applications.

-- A set of documents would now show as an application: it's kept, archived.
UPDATE "Application" SET "archivedAt" = CURRENT_TIMESTAMP WHERE "documentsOnly" AND "archivedAt" IS NULL;

DELETE FROM "ApplicationEvent" WHERE "kind" IN ('SENT_SUGGESTED', 'AUTOPILOT_ALLOWED');

-- AlterEnum
BEGIN;
CREATE TYPE "AiProvider_new" AS ENUM ('OPENAI', 'ANTHROPIC', 'MISTRAL');
ALTER TYPE "AiProvider" RENAME TO "AiProvider_old";
ALTER TYPE "AiProvider_new" RENAME TO "AiProvider";
DROP TYPE "public"."AiProvider_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "AutopilotSend" DROP CONSTRAINT "AutopilotSend_applicationId_fkey";

-- DropForeignKey
ALTER TABLE "EmailMessage" DROP CONSTRAINT "EmailMessage_applicationId_fkey";

-- DropForeignKey
ALTER TABLE "NotificationDelivery" DROP CONSTRAINT "NotificationDelivery_channelId_fkey";

-- DropForeignKey
ALTER TABLE "Startup" DROP CONSTRAINT "Startup_applicationId_fkey";

-- DropForeignKey
ALTER TABLE "Startup" DROP CONSTRAINT "Startup_profileId_fkey";

-- DropIndex
DROP INDEX "Application_documentsOnly_updatedAt_idx";

-- AlterTable
ALTER TABLE "Application" DROP COLUMN "documentsOnly",
DROP COLUMN "emailThreadId",
DROP COLUMN "interviewCalendarId",
DROP COLUMN "interviewEventId";

-- AlterTable
ALTER TABLE "Offer" DROP COLUMN "fromEmailId";

-- DropTable
DROP TABLE "AiUsage";

-- DropTable
DROP TABLE "AutopilotSend";

-- DropTable
DROP TABLE "ClaudePaste";

-- DropTable
DROP TABLE "EmailMessage";

-- DropTable
DROP TABLE "GoogleAccount";

-- DropTable
DROP TABLE "InstalledPortal";

-- DropTable
DROP TABLE "MailAccount";

-- DropTable
DROP TABLE "NotificationChannel";

-- DropTable
DROP TABLE "NotificationDelivery";

-- DropTable
DROP TABLE "PortalCatalog";

-- DropTable
DROP TABLE "Startup";

-- DropTable
DROP TABLE "StartupBlock";

-- DropEnum
DROP TYPE "AutopilotStatus";

-- DropEnum
DROP TYPE "EmailDirection";

-- DropEnum
DROP TYPE "MailAccountKind";

-- DropEnum
DROP TYPE "NotificationChannelType";

-- DropEnum
DROP TYPE "NotificationDeliveryStatus";

-- DropEnum
DROP TYPE "StartupStatus";


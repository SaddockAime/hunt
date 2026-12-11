-- CreateEnum
CREATE TYPE "MailAccountKind" AS ENUM ('IMAP', 'MICROSOFT');

-- CreateTable
CREATE TABLE "MailAccount" (
    "id" TEXT NOT NULL DEFAULT 'mail',
    "kind" "MailAccountKind" NOT NULL,
    "email" TEXT NOT NULL,
    "imapHost" TEXT NOT NULL DEFAULT '',
    "imapPort" INTEGER NOT NULL DEFAULT 993,
    "smtpHost" TEXT NOT NULL DEFAULT '',
    "smtpPort" INTEGER NOT NULL DEFAULT 465,
    "username" TEXT NOT NULL DEFAULT '',
    "secretEnc" TEXT NOT NULL,
    "scopes" TEXT NOT NULL DEFAULT '',
    "cursor" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "syncProblem" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailAccount_pkey" PRIMARY KEY ("id")
);

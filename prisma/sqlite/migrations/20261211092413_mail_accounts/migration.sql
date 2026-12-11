-- CreateTable
CREATE TABLE "MailAccount" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'mail',
    "kind" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "imapHost" TEXT NOT NULL DEFAULT '',
    "imapPort" INTEGER NOT NULL DEFAULT 993,
    "smtpHost" TEXT NOT NULL DEFAULT '',
    "smtpPort" INTEGER NOT NULL DEFAULT 465,
    "username" TEXT NOT NULL DEFAULT '',
    "secretEnc" TEXT NOT NULL,
    "scopes" TEXT NOT NULL DEFAULT '',
    "cursor" TEXT,
    "lastSyncAt" DATETIME,
    "syncProblem" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

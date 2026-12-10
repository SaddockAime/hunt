-- AlterTable
ALTER TABLE "AgentCandidate" ADD COLUMN "closesAt" DATETIME;

-- AlterTable
ALTER TABLE "Posting" ADD COLUMN "closesAt" DATETIME;

-- CreateTable
CREATE TABLE "Answer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "question" TEXT NOT NULL DEFAULT '',
    "answer" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "Answer_sort_idx" ON "Answer"("sort");

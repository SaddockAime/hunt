-- AlterTable
ALTER TABLE "AgentCandidate" ADD COLUMN     "closesAt" DATE;

-- AlterTable
ALTER TABLE "Posting" ADD COLUMN     "closesAt" DATE;

-- CreateTable
CREATE TABLE "Answer" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL DEFAULT '',
    "answer" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Answer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Answer_sort_idx" ON "Answer"("sort");

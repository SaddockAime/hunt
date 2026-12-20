-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "documentsOnly" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Application_documentsOnly_updatedAt_idx" ON "Application"("documentsOnly", "updatedAt");

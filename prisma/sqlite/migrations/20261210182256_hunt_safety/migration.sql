-- CreateTable
CREATE TABLE "EmployerCheck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyKey" TEXT NOT NULL,
    "findings" JSONB NOT NULL,
    "checkedWith" TEXT NOT NULL,
    "checkedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "BlockedCompany" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "EmployerCheck_companyKey_key" ON "EmployerCheck"("companyKey");

-- CreateIndex
CREATE UNIQUE INDEX "BlockedCompany_companyKey_key" ON "BlockedCompany"("companyKey");

-- CreateTable
CREATE TABLE "EmployerCheck" (
    "id" TEXT NOT NULL,
    "companyKey" TEXT NOT NULL,
    "findings" JSONB NOT NULL,
    "checkedWith" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployerCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BlockedCompany" (
    "id" TEXT NOT NULL,
    "companyKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlockedCompany_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmployerCheck_companyKey_key" ON "EmployerCheck"("companyKey");

-- CreateIndex
CREATE UNIQUE INDEX "BlockedCompany_companyKey_key" ON "BlockedCompany"("companyKey");

-- CreateTable
CREATE TABLE "FinalExamAccessGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "grantedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3),
    "ignoreCourse" BOOLEAN NOT NULL DEFAULT false,
    "grantedById" TEXT,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" TEXT,
    "requestId" VARCHAR(64),

    CONSTRAINT "FinalExamAccessGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalExamCountReset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "FinalExamType" NOT NULL,
    "resetAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "adminId" TEXT,
    "previousUsed" INTEGER NOT NULL DEFAULT 0,
    "requestId" VARCHAR(64),

    CONSTRAINT "FinalExamCountReset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinalExamAccessGrant_requestId_key" ON "FinalExamAccessGrant"("requestId");

-- CreateIndex
CREATE INDEX "FinalExamAccessGrant_userId_revokedAt_idx" ON "FinalExamAccessGrant"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "FinalExamAccessGrant_revokedAt_expiresAt_idx" ON "FinalExamAccessGrant"("revokedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "FinalExamCountReset_userId_type_resetAt_idx" ON "FinalExamCountReset"("userId", "type", "resetAt");

-- CreateIndex
CREATE UNIQUE INDEX "FinalExamCountReset_requestId_type_key" ON "FinalExamCountReset"("requestId", "type");

-- AddForeignKey
ALTER TABLE "FinalExamAccessGrant" ADD CONSTRAINT "FinalExamAccessGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalExamCountReset" ADD CONSTRAINT "FinalExamCountReset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


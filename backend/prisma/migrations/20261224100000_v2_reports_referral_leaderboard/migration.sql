-- AlterTable
ALTER TABLE "User" ADD COLUMN     "avatarAssetId" VARCHAR(36),
ADD COLUMN     "leaderboardHidden" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "referralCode" VARCHAR(16);

-- CreateTable
CREATE TABLE "ExamReportedQuestion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "language" VARCHAR(10) NOT NULL,
    "category" VARCHAR(4) NOT NULL,
    "examDate" DATE NOT NULL,
    "text" VARCHAR(2000) NOT NULL,
    "options" JSONB NOT NULL,
    "correctIndex" INTEGER,
    "comment" VARCHAR(1000),
    "status" VARCHAR(20) NOT NULL DEFAULT 'sent',
    "adminNote" VARCHAR(500),
    "questionId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ExamReportedQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "referredUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bonusStatus" VARCHAR(20),
    "bonusAmount" INTEGER,
    "bonusGrantedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaderboardStat" (
    "userId" TEXT NOT NULL,
    "tests" INTEGER NOT NULL DEFAULT 0,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "timeSec" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "LeaderboardStat_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "ExamReportedQuestion_userId_createdAt_idx" ON "ExamReportedQuestion"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ExamReportedQuestion_status_createdAt_idx" ON "ExamReportedQuestion"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_referredUserId_key" ON "Referral"("referredUserId");

-- CreateIndex
CREATE INDEX "Referral_referrerId_createdAt_idx" ON "Referral"("referrerId", "createdAt");

-- CreateIndex
CREATE INDEX "LeaderboardStat_tests_correct_timeSec_idx" ON "LeaderboardStat"("tests" DESC, "correct" DESC, "timeSec");

-- CreateIndex
CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");

-- AddForeignKey
ALTER TABLE "ExamReportedQuestion" ADD CONSTRAINT "ExamReportedQuestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referredUserId_fkey" FOREIGN KEY ("referredUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaderboardStat" ADD CONSTRAINT "LeaderboardStat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- v2 4-bosqich: imtihon topshirish. Faqat QO'SHUVCHI: 2 ta yangi jadval va indekslar; mavjud jadvallar o'zgarmaydi.
-- CreateTable
CREATE TABLE "MockExamAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'in_progress',
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadlineAt" TIMESTAMPTZ(3) NOT NULL,
    "finishedAt" TIMESTAMPTZ(3),
    "total" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "passCorrect" INTEGER NOT NULL,
    "free" BOOLEAN NOT NULL DEFAULT false,
    "answered" INTEGER NOT NULL DEFAULT 0,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "passed" BOOLEAN,

    CONSTRAINT "MockExamAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockExamItem" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "questionId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "correctOptionId" VARCHAR(64) NOT NULL,
    "selectedOptionId" VARCHAR(64),
    "correct" BOOLEAN,
    "answeredAt" TIMESTAMPTZ(3),

    CONSTRAINT "MockExamItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MockExamAttempt_userId_startedAt_idx" ON "MockExamAttempt"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "MockExamAttempt_status_deadlineAt_idx" ON "MockExamAttempt"("status", "deadlineAt");

-- CreateIndex
CREATE INDEX "MockExamItem_questionId_idx" ON "MockExamItem"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "MockExamItem_attemptId_position_key" ON "MockExamItem"("attemptId", "position");

-- AddForeignKey
ALTER TABLE "MockExamAttempt" ADD CONSTRAINT "MockExamAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockExamItem" ADD CONSTRAINT "MockExamItem_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "MockExamAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Bir foydalanuvchida bir vaqtda faqat bitta faol urinish (ikki marta bosish / ikki qurilma).
CREATE UNIQUE INDEX "MockExamAttempt_one_active_per_user" ON "MockExamAttempt"("userId") WHERE "status" = 'in_progress';

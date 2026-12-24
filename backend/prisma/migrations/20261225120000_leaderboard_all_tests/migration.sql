-- AlterTable
ALTER TABLE "TopicTestAttempt" ADD COLUMN     "answered" INTEGER,
ADD COLUMN     "durationSec" INTEGER;

-- CreateTable
CREATE TABLE "LeaderboardCredit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "refId" VARCHAR(64) NOT NULL,
    "day" DATE NOT NULL,
    "correct" INTEGER NOT NULL,
    "timeSec" INTEGER NOT NULL,
    "sourceId" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaderboardCredit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LeaderboardCredit_userId_kind_refId_day_key" ON "LeaderboardCredit"("userId", "kind", "refId", "day");

-- AddForeignKey
ALTER TABLE "LeaderboardCredit" ADD CONSTRAINT "LeaderboardCredit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill: mavjud mos urinishlar (sinov imtihoni va random test, arxivlanganlari ham) credit'ga.
-- Mavzu/bilet urinishlarida davomiylik saqlanmagan — ular shu migratsiyadan keyin hisoblanadi.
INSERT INTO "LeaderboardCredit" ("id", "userId", "kind", "refId", "day", "correct", "timeSec", "sourceId", "createdAt")
SELECT gen_random_uuid(), a."userId", 'mock', a."id", (a."finishedAt" AT TIME ZONE 'Asia/Tashkent')::date, a."correct",
       LEAST(a."minutes" * 60, GREATEST(0, EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")))::int), a."id", now()
FROM "MockExamAttempt" a
WHERE a."status" IN ('finished', 'expired') AND a."finishedAt" IS NOT NULL
  AND a."answered" * 2 >= a."total"
  AND EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")) >= a."answered" * 2
UNION ALL
SELECT gen_random_uuid(), a."userId", 'random', a."id", (a."finishedAt" AT TIME ZONE 'Asia/Tashkent')::date, a."correct",
       GREATEST(0, EXTRACT(EPOCH FROM (LEAST(a."finishedAt", a."deadlineAt") - a."startedAt")))::int, a."id", now()
FROM "RandomTestAttempt" a
WHERE a."status" IN ('finished', 'expired') AND a."finishedAt" IS NOT NULL
  AND a."answered" * 2 >= a."total"
  AND EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")) >= a."answered" * 2
ON CONFLICT DO NOTHING;

INSERT INTO "LeaderboardStat" ("userId", "tests", "correct", "timeSec", "updatedAt")
SELECT c."userId", COUNT(*)::int, COALESCE(SUM(c."correct"), 0)::int, COALESCE(SUM(c."timeSec"), 0)::int, now()
FROM "LeaderboardCredit" c GROUP BY c."userId"
ON CONFLICT ("userId") DO UPDATE SET "tests" = EXCLUDED."tests", "correct" = EXCLUDED."correct", "timeSec" = EXCLUDED."timeSec", "updatedAt" = now();

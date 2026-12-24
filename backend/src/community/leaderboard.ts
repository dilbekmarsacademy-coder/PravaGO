import { Prisma, type PrismaClient } from "@prisma/client";

/** Bir savolga o'rtacha shundan kam vaqt — bot yoki tasodifiy bosish: urinish reytingga kirmaydi. */
export const MIN_SECONDS_PER_ANSWER = 2;

type Db = Pick<PrismaClient, "$executeRaw">;

/**
 * Foydalanuvchilarning reyting yig'masini yakunlangan imtihonlardan qayta hisoblaydi (idempotent).
 * Hisobga olinmaydi: savollarning yarmidan kamiga javob berilgan va o'ta tez yechilgan urinishlar.
 * Mezon bo'yicha urinish qolmasa — yozuv o'chiriladi.
 */
export async function recomputeLeaderboard(db: Db, userIds: string[]): Promise<void> {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  const list = Prisma.join(ids);
  await db.$executeRaw`
    WITH q AS (
      SELECT a."userId",
             COUNT(*)::int AS tests,
             COALESCE(SUM(a.correct), 0)::int AS correct,
             COALESCE(SUM(LEAST(a.minutes * 60, GREATEST(0, EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")))::int)), 0)::int AS "timeSec"
      FROM "MockExamAttempt" a
      WHERE a."userId" IN (${list})
        AND a.status IN ('finished', 'expired')
        AND a."finishedAt" IS NOT NULL
        AND a.answered * 2 >= a.total
        AND EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")) >= a.answered * ${MIN_SECONDS_PER_ANSWER}
      GROUP BY a."userId"
    )
    INSERT INTO "LeaderboardStat" ("userId", tests, correct, "timeSec", "updatedAt")
    SELECT "userId", tests, correct, "timeSec", now() FROM q
    ON CONFLICT ("userId") DO UPDATE SET tests = EXCLUDED.tests, correct = EXCLUDED.correct, "timeSec" = EXCLUDED."timeSec", "updatedAt" = now()`;
  await db.$executeRaw`
    DELETE FROM "LeaderboardStat" s
    WHERE s."userId" IN (${list})
      AND NOT EXISTS (
        SELECT 1 FROM "MockExamAttempt" a
        WHERE a."userId" = s."userId" AND a.status IN ('finished', 'expired') AND a."finishedAt" IS NOT NULL
          AND a.answered * 2 >= a.total
          AND EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")) >= a.answered * ${MIN_SECONDS_PER_ANSWER})`;
}

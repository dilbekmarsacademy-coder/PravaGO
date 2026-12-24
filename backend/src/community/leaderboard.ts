import { Prisma, type PrismaClient } from "@prisma/client";

/** Bir savolga o'rtacha shundan kam vaqt — bot yoki tasodifiy bosish: urinish reytingga kirmaydi. */
export const MIN_SECONDS_PER_ANSWER = 2;

type Db = Pick<PrismaClient, "$executeRaw">;

/**
 * Reytingga kiradigan urinishlar (barcha turlar): savollarning kamida yarmiga javob berilgan va
 * o'ta tez yechilmagan (o'rtacha < MIN_SECONDS_PER_ANSWER soniya/savol). Arxivlangan urinishlar ham
 * kiradi — haftalik reset faqat `archivedAt` qo'yadi, reyting kamaymasligi kerak.
 * - mock / random: har urinish — yangi savollar to'plami, refId = urinish;
 * - topic / ticket: bitta mavzu (bilet) testi kuniga (Toshkent) bir marta, refId = mavzu.
 *   Davomiylik serverda hisoblanadi (`durationSec`); eski yozuvlar (null) hisobga olinmaydi.
 */
function sources(list: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT a."userId", 'mock'::text AS kind, a.id AS "refId", (a."finishedAt" AT TIME ZONE 'Asia/Tashkent')::date AS day, a.correct,
           LEAST(a.minutes * 60, GREATEST(0, EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")))::int) AS "timeSec", a.id AS "sourceId"
    FROM "MockExamAttempt" a
    WHERE a."userId" IN (${list}) AND a.status IN ('finished', 'expired') AND a."finishedAt" IS NOT NULL
      AND a.answered * 2 >= a.total
      AND EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")) >= a.answered * ${MIN_SECONDS_PER_ANSWER}
    UNION ALL
    SELECT a."userId", 'random', a.id, (a."finishedAt" AT TIME ZONE 'Asia/Tashkent')::date, a.correct,
           GREATEST(0, EXTRACT(EPOCH FROM (LEAST(a."finishedAt", a."deadlineAt") - a."startedAt")))::int, a.id
    FROM "RandomTestAttempt" a
    WHERE a."userId" IN (${list}) AND a.status IN ('finished', 'expired') AND a."finishedAt" IS NOT NULL
      AND a.answered * 2 >= a.total
      AND EXTRACT(EPOCH FROM (a."finishedAt" - a."startedAt")) >= a.answered * ${MIN_SECONDS_PER_ANSWER}
    UNION ALL
    SELECT a."userId", CASE WHEN g."isTickets" THEN 'ticket' ELSE 'topic' END, a."topicId", (a."createdAt" AT TIME ZONE 'Asia/Tashkent')::date,
           a.correct, a."durationSec", a.id
    FROM "TopicTestAttempt" a JOIN "Topic" t ON t.id = a."topicId" LEFT JOIN "TestGroup" g ON g.id = t."groupId"
    WHERE a."userId" IN (${list}) AND a.answered IS NOT NULL AND a."durationSec" IS NOT NULL AND a.total > 0
      AND a.answered * 2 >= a.total
      AND a."durationSec" >= a.answered * ${MIN_SECONDS_PER_ANSWER}`;
}

/**
 * Foydalanuvchilarning reyting yig'masini yangilaydi (idempotent):
 * 1) mos urinishlar `LeaderboardCredit`ga qo'shiladi — bitta kalitga (tur, test, kun) kunning eng yaxshi natijasi;
 * 2) `LeaderboardStat` — credit'lar yig'indisi. Credit'lar haftalik resetda o'chirilmaydi va
 *    arxivlanmaydi, shuning uchun reyting kamaymaydi (manba urinish o'chirilsa ham).
 */
export async function recomputeLeaderboard(db: Db, userIds: string[]): Promise<void> {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  const list = Prisma.join(ids);
  await db.$executeRaw`
    INSERT INTO "LeaderboardCredit" (id, "userId", kind, "refId", day, correct, "timeSec", "sourceId", "createdAt")
    SELECT gen_random_uuid(), s."userId", s.kind, s."refId", s.day, s.correct, s."timeSec", s."sourceId", now()
    FROM (
      SELECT DISTINCT ON ("userId", kind, "refId", day) *
      FROM (${sources(list)}) x
      ORDER BY "userId", kind, "refId", day, correct DESC, "timeSec" ASC
    ) s
    ON CONFLICT ("userId", kind, "refId", day) DO UPDATE
      SET correct = EXCLUDED.correct, "timeSec" = EXCLUDED."timeSec", "sourceId" = EXCLUDED."sourceId"
      WHERE EXCLUDED.correct > "LeaderboardCredit".correct
         OR (EXCLUDED.correct = "LeaderboardCredit".correct AND EXCLUDED."timeSec" < "LeaderboardCredit"."timeSec")`;
  await db.$executeRaw`
    INSERT INTO "LeaderboardStat" ("userId", tests, correct, "timeSec", "updatedAt")
    SELECT c."userId", COUNT(*)::int, COALESCE(SUM(c.correct), 0)::int, COALESCE(SUM(c."timeSec"), 0)::int, now()
    FROM "LeaderboardCredit" c WHERE c."userId" IN (${list})
    GROUP BY c."userId"
    ON CONFLICT ("userId") DO UPDATE SET tests = EXCLUDED.tests, correct = EXCLUDED.correct, "timeSec" = EXCLUDED."timeSec", "updatedAt" = now()
    WHERE ("LeaderboardStat".tests, "LeaderboardStat".correct, "LeaderboardStat"."timeSec")
          IS DISTINCT FROM (EXCLUDED.tests, EXCLUDED.correct, EXCLUDED."timeSec")`;
}

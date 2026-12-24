import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashSecret } from "../src/admin/password";
import { AppModule } from "../src/app.module";
import { recomputeLeaderboard } from "../src/community/leaderboard";
import { LeaderboardService } from "../src/community/leaderboard.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { RandomTestsService } from "../src/random-tests/random-tests.service";
import { WeeklyResetService } from "../src/weekly-reset/weekly-reset.service";
import { configureAdminEnv, createTestAdmin } from "./helpers/admin";

// Bilimlar jangi: sinov imtihonidan tashqari bilet, mavzu testi va random test ham hisoblanadi;
// bitta bilet/mavzu kuniga bir marta; yarmidan kam javob va o'ta tez urinish kirmaydi;
// haftalik reset (va manba urinish o'chirilishi) reytingni kamaytirmaydi.

const PASSWORD = "Jang-Parol-77";
const PHONE = "+998783040001";
const PHONE2 = "+998783040002";
const TOPIC = "e2e-lb-mavzu";
const TICKET = "e2e-lb-bilet-1";
const GROUP = "e2e-lb-biletlar";
const ADMIN = "e2e-lb-admin";

let app: INestApplication;
let prisma: PrismaService;
let userId = "";
let user2 = "";
let auth: { Authorization: string };
const questions: Record<string, { id: string; correct: string; wrong: string }[]> = {};
const http = () => request(app.getHttpServer());

async function cleanup() {
  await prisma.user.deleteMany({ where: { phone: { in: [PHONE, PHONE2] } } });
  await prisma.topic.deleteMany({ where: { slug: { in: [TOPIC, TICKET] } } });
  await prisma.testGroup.deleteMany({ where: { name: GROUP } });
}

async function makeTopic(slug: string, groupId: string | null) {
  const topic = await prisma.topic.create({ data: { slug, title: slug, kind: groupId ? "collection" : "course", groupId } });
  questions[slug] = [];
  for (let i = 1; i <= 10; i++) {
    const q = await prisma.question.create({
      data: { topicId: topic.id, order: i, text: `${slug} savol ${i}`, keyword: "kalit", options: { create: [{ text: "To'g'ri", isCorrect: true, order: 1 }, { text: "Xato", isCorrect: false, order: 2 }] } },
      include: { options: true },
    });
    questions[slug].push({ id: q.id, correct: q.options.find((o) => o.isCorrect)!.id, wrong: q.options.find((o) => !o.isCorrect)!.id });
  }
}

/** Mavzu testi: check-answer izlari (AnswerLog) `sec` soniya oldin boshlangan, keyin natija yuboriladi. */
async function solve(slug: string, opts: { answered: number; correct: number; sec: number }) {
  const qs = questions[slug].slice(0, opts.answered);
  const start = Date.now() - opts.sec * 1000;
  // Vaqt o'tishi: oldingi urinishlar shu yechishdan oldin bo'lgan (real oqimda check-answer'lar ulardan keyin).
  await prisma.topicTestAttempt.updateMany({ where: { userId, createdAt: { gte: new Date(start - 1000) } }, data: { createdAt: new Date(start - 1000) } });
  await prisma.answerLog.createMany({ data: qs.map((q, i) => ({ userId, questionId: q.id, correct: i < opts.correct, createdAt: new Date(start + i) })) });
  const answers = qs.map((q, i) => ({ questionId: q.id, optionId: i < opts.correct ? q.correct : q.wrong }));
  await http().post(`/topics/${slug}/attempts`).set(auth).send({ answers }).expect(201);
}

const stat = () => prisma.leaderboardStat.findUnique({ where: { userId }, select: { tests: true, correct: true, timeSec: true } });
const credits = () => prisma.leaderboardCredit.findMany({ where: { userId }, orderBy: [{ kind: "asc" }, { day: "asc" }] });

beforeAll(async () => {
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await cleanup();
  const group = await prisma.testGroup.create({ data: { name: GROUP, isTickets: true } });
  await makeTopic(TOPIC, null);
  await makeTopic(TICKET, group.id);
  const u = await prisma.user.create({ data: { phone: PHONE, passwordHash: await hashSecret(PASSWORD), firstName: "Jasur", lastName: "Jangchi", registeredAt: new Date() } });
  userId = u.id;
  user2 = (await prisma.user.create({ data: { phone: PHONE2, passwordHash: await hashSecret(PASSWORD), firstName: "Ikkinchi", lastName: "Jangchi", registeredAt: new Date() } })).id;
  const res = await http().post("/auth/login").send({ phone: PHONE, password: PASSWORD }).expect(200);
  auth = { Authorization: `Bearer ${(res.body as { token: string }).token}` };
});

afterAll(async () => {
  await cleanup();
  await app.close();
});

describe("Bilimlar jangi — barcha test turlari", () => {
  it("mavzu testi va bilet hisoblanadi; davomiylik serverda; yarmidan kam va o'ta tez — yo'q", async () => {
    await solve(TOPIC, { answered: 10, correct: 7, sec: 120 });
    expect(await stat()).toMatchObject({ tests: 1, correct: 7 });
    const attempt = await prisma.topicTestAttempt.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: "desc" } });
    expect(attempt.answered).toBe(10);
    expect(attempt.durationSec).toBeGreaterThanOrEqual(119);
    expect(attempt.durationSec).toBeLessThan(140);

    await solve(TICKET, { answered: 10, correct: 9, sec: 200 });
    expect(await stat()).toMatchObject({ tests: 2, correct: 16 });
    expect((await credits()).map((c) => c.kind).sort()).toEqual(["ticket", "topic"]);

    // Ikkinchi foydalanuvchida: yarmidan kam javob va o'ta tez (10 savol 5 soniyada) — hisoblanmaydi.
    const t = await prisma.topic.findUniqueOrThrow({ where: { slug: TOPIC } });
    await prisma.topicTestAttempt.create({ data: { userId: user2, topicId: t.id, correct: 4, total: 10, percent: 40, answered: 4, durationSec: 300 } });
    await prisma.topicTestAttempt.create({ data: { userId: user2, topicId: t.id, correct: 10, total: 10, percent: 100, answered: 10, durationSec: 5 } });
    // Eski yozuv (davomiylik saqlanmagan) — hisoblanmaydi.
    await prisma.topicTestAttempt.create({ data: { userId: user2, topicId: t.id, correct: 10, total: 10, percent: 100 } });
    await recomputeLeaderboard(prisma, [user2]);
    expect(await prisma.leaderboardCredit.count({ where: { userId: user2 } })).toBe(0);
  });

  it("bitta bilet/mavzu kuniga bir marta (kunning eng yaxshi natijasi); boshqa kunda — yana", async () => {
    await solve(TOPIC, { answered: 10, correct: 10, sec: 150 }); // shu kuni qayta: tests o'zgarmaydi, natija yaxshilanadi
    await solve(TOPIC, { answered: 10, correct: 3, sec: 150 }); // yomonroq — eng yaxshisi qoladi
    expect(await stat()).toMatchObject({ tests: 2, correct: 19 });
    const topicCredit = (await credits()).filter((c) => c.kind === "topic");
    expect(topicCredit).toHaveLength(1);
    expect(topicCredit[0].correct).toBe(10);

    const t = await prisma.topic.findUniqueOrThrow({ where: { slug: TOPIC } });
    await prisma.topicTestAttempt.create({
      data: { userId, topicId: t.id, correct: 6, total: 10, percent: 60, answered: 10, durationSec: 100, createdAt: new Date(Date.now() - 26 * 3600_000) },
    });
    await recomputeLeaderboard(prisma, [userId]);
    expect(await stat()).toMatchObject({ tests: 3, correct: 25 });
  });

  it("random test: tugatilgan va vaqti o'tgan (expireOverdue) hisoblanadi; har urinish alohida", async () => {
    const started = new Date(Date.now() - 10 * 60_000);
    await prisma.randomTestAttempt.create({ data: { userId, size: 20, total: 20, status: "finished", startedAt: started, deadlineAt: new Date(started.getTime() + 25 * 60_000), finishedAt: new Date(), answered: 20, correct: 15, percent: 75 } });
    await prisma.randomTestAttempt.create({ data: { userId, size: 20, total: 20, status: "finished", startedAt: started, deadlineAt: new Date(started.getTime() + 25 * 60_000), finishedAt: new Date(), answered: 5, correct: 5, percent: 25 } }); // yarmidan kam
    await recomputeLeaderboard(prisma, [userId]);
    expect(await stat()).toMatchObject({ tests: 4, correct: 40 });

    // Vaqti o'tgan, 12/20 javob — expireOverdue reytingga qo'shadi.
    const old = new Date(Date.now() - 40 * 60_000);
    await prisma.randomTestAttempt.create({ data: { userId, size: 20, total: 20, status: "in_progress", startedAt: old, deadlineAt: new Date(old.getTime() + 25 * 60_000), answered: 12, correct: 8 } });
    await app.get(RandomTestsService).expireOverdue(userId);
    expect(await stat()).toMatchObject({ tests: 5, correct: 48 });
    const random = (await credits()).filter((c) => c.kind === "random");
    expect(random).toHaveLength(2);
    expect(random.find((c) => c.correct === 8)?.timeSec).toBe(25 * 60);
  });

  it("haftalik reset, to'liq nollash va manba urinishlarning o'chirilishi reytingni kamaytirmaydi", async () => {
    app.get(LeaderboardService).resetCache();
    const before = await stat();
    const rankBefore = ((await http().get("/me/leaderboard").set(auth).expect(200)).body as { entry: { tests: number } }).entry;
    expect(rankBefore.tests).toBe(before!.tests);

    const adminId = await createTestAdmin(prisma, ADMIN, "Jang-Admin-Parol-77");
    const reset = app.get(WeeklyResetService);
    await reset.manual(adminId, false);
    await reset.resetUser(userId, adminId, false);
    await reset.fullReset({ dryRun: false, adminId, weekKey: `e2e-lb-full-${Date.now()}` });
    expect(await prisma.topicTestAttempt.count({ where: { userId, archivedAt: null } })).toBe(0);
    await recomputeLeaderboard(prisma, [userId]);
    expect(await stat()).toEqual(before);

    // Manba yozuvlar o'chirilsa ham (masalan, mavzu o'chirilib, urinishlar kaskad bilan ketsa).
    await prisma.topicTestAttempt.deleteMany({ where: { userId } });
    await prisma.randomTestAttempt.deleteMany({ where: { userId } });
    await recomputeLeaderboard(prisma, [userId]);
    expect(await stat()).toEqual(before);

    // Reset'dan keyin o'sha kuni o'sha mavzu yana yechilsa — ikki marta hisoblanmaydi.
    await solve(TOPIC, { answered: 10, correct: 10, sec: 90 });
    expect((await stat())!.tests).toBe(before!.tests);
  });
});

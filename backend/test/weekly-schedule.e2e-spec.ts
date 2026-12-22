import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { FinalExamStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService, hashToken } from "../src/auth/auth.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { WeeklyResetService, type ResetResult } from "../src/weekly-reset/weekly-reset.service";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";

// Yangi haftalik jadval (WEEKLY_SCHEDULE_START): shanba 01:00 "exam" reset, dushanba 22:00
// "daily" reset (+ mavzular qulfi qayta yopiladi), imtihon oynasi, eski shanba 22:00 reset'i
// bilan ikki marta nollanmaslik, catch-up xatosi so'rovni buzmasligi, admin. Soat — soxta
// (faqat Date), vaqtlar Asia/Tashkent (+05:00). Faqat test bazasi.

const T = (local: string) => new Date(`${local}+05:00`);
const START = "2026-12-19T01:00:00+05:00";
const SLUGS = ["day1-topic1", "day1-topic2", "day1-topic3"];
const PER_TOPIC = 10;
const CRON_SECRET = "e2e-weekly-schedule-cron-secret";
const ADMIN = "e2e-wsched";
const PASSWORD = "Weekly-Schedule-2026";

let app: INestApplication;
let prisma: PrismaService;
let service: WeeklyResetService;
let admin: Record<string, string>;
const http = () => request(app.getHttpServer());
const topicIds: Record<string, string> = {};
const questions: { id: string; topicId: string; correctId: string; optionIds: string[] }[] = [];
let paymentCounts: number[] = [];

function at(local: string) {
  vi.setSystemTime(T(local));
}

async function newUser(name: string, exempt = false) {
  const { token } = await app.get(AuthService).createAnonymousSession();
  const session = await prisma.session.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
  await prisma.user.update({ where: { id: session.userId }, data: { firstName: name, lastName: "Jadval", registeredAt: new Date(), weeklyResetExempt: exempt } });
  return { auth: { Authorization: `Bearer ${token}` }, userId: session.userId };
}

/** Yakuniy imtihon urinishi (Q20) — bevosita bazaga. */
async function seedExam(userId: string, status: FinalExamStatus, startedAt: Date, answers: Record<number, string> = {}) {
  const items = questions.slice(0, 20).map((q) => ({ questionId: q.id, topicId: q.topicId, topicSlug: "day1-topic1", day: 1, optionOrder: q.optionIds, locked: false }));
  return prisma.finalExamAttempt.create({
    data: {
      userId,
      type: "Q20",
      status,
      startedAt,
      expiresAt: new Date(startedAt.getTime() + 25 * 60_000),
      finishedAt: status === "IN_PROGRESS" ? null : new Date(startedAt.getTime() + 60_000),
      totalQuestions: 20,
      correctCount: status === "IN_PROGRESS" ? 0 : 19,
      scorePercent: status === "IN_PROGRESS" ? 0 : 95,
      questions: items,
      answers: Object.fromEntries(Object.entries(answers).map(([pos, optionId]) => [pos, { optionId, answeredAt: startedAt.toISOString() }])),
    },
  });
}

async function seedRandom(userId: string, startedAt: Date) {
  return prisma.randomTestAttempt.create({
    data: { userId, size: 20, total: 20, status: "finished", startedAt, deadlineAt: startedAt, finishedAt: startedAt, answered: 20, correct: 18, percent: 90 },
  });
}

const live = async (userId: string) => {
  const [topic, random, exams, lessons] = await Promise.all([
    prisma.topicTestAttempt.count({ where: { userId, archivedAt: null } }),
    prisma.randomTestAttempt.count({ where: { userId, archivedAt: null, status: { not: "in_progress" } } }),
    prisma.finalExamAttempt.count({ where: { userId, archivedAt: null } }),
    prisma.lessonProgress.count({ where: { userId, completedAt: { not: null } } }),
  ]);
  return { topic, random, exams, lessons };
};

const passedBefore = async (auth: Record<string, string>) => ((await http().get("/attempts/passed-before").set(auth).expect(200)).body as string[]).sort();
const byKey = (results: ResetResult[], weekKey: string) => results.find((r) => r.weekKey === weekKey);

async function countPayments(): Promise<number[]> {
  return Promise.all([prisma.order.count(), prisma.payment.count(), prisma.paymeTransaction.count(), prisma.clickTransaction.count(), prisma.subscription.count(), prisma.certificate.count()]);
}

beforeAll(async () => {
  process.env.PAYMENT_ENFORCED = "false";
  process.env.CRON_SECRET = CRON_SECRET;
  delete process.env.WEEKLY_SCHEDULE_START;
  delete process.env.INITIAL_RESET_ON_DEPLOY;
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  service = app.get(WeeklyResetService);
  await prisma.weeklyReset.deleteMany({});
  await prisma.topic.deleteMany({ where: { OR: [{ slug: { in: SLUGS } }, { kind: "course", slug: { startsWith: "day" } }] } });
  for (const slug of SLUGS) {
    const topic = await prisma.topic.create({ data: { slug, title: `Mavzu ${slug}` } });
    topicIds[slug] = topic.id;
    for (let i = 1; i <= PER_TOPIC; i++) {
      const q = await prisma.question.create({
        data: { topicId: topic.id, order: i, text: `Жадвал ${slug} ${i}`, keyword: "", options: { create: [{ order: 1, text: "Ҳа", isCorrect: true }, { order: 2, text: "Йўқ" }] } },
        include: { options: { orderBy: { order: "asc" } } },
      });
      questions.push({ id: q.id, topicId: topic.id, correctId: q.options[0].id, optionIds: q.options.map((o) => o.id) });
    }
  }
  await createTestAdmin(prisma, ADMIN, PASSWORD);
  admin = await adminHeaders(app, ADMIN, PASSWORD, "10.78.0.1");
  paymentCounts = await countPayments();
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  vi.useRealTimers();
  delete process.env.WEEKLY_SCHEDULE_START;
  delete process.env.CRON_SECRET;
  // Kelajak sanali reset yozuvlari boshqa testlarning passedBefore'iga ta'sir qilmasin.
  await prisma.weeklyReset.deleteMany({});
  await prisma.topic.deleteMany({ where: { slug: { in: SLUGS } } });
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  await app.close();
});

describe("WEEKLY_SCHEDULE_START dan oldin", () => {
  it("env yo'q yoki boshlanish kelmagan — hech narsa nollanmaydi, imtihon hozirgidek", async () => {
    process.env.WEEKLY_SCHEDULE_START = START;
    at("2026-12-18T15:00:00"); // juma, boshlanishdan oldin
    const u = await newUser("Oldin");
    // createdAt aniq: Prisma @default(now()) soxtalashtirilgan vaqtni emas, haqiqiy soatni oladi.
    await prisma.topicTestAttempt.create({ data: { userId: u.userId, topicId: topicIds["day1-topic1"], correct: 10, total: 10, percent: 100, createdAt: T("2026-12-18T14:00:00") } });
    await seedRandom(u.userId, T("2026-12-18T10:00:00"));
    await seedExam(u.userId, "FINISHED", T("2026-12-18T09:00:00"));
    const before = await live(u.userId);
    const archiveBefore = await prisma.weeklyResultArchive.count();

    expect(await service.runScheduledDue("cron")).toEqual([]);
    await service.safeCatchUp();
    await http().get("/cron/exam-week-reset").set({ Authorization: `Bearer ${CRON_SECRET}` }).expect(200, { results: [] });
    expect(await live(u.userId)).toEqual(before);
    expect(await prisma.weeklyResultArchive.count()).toBe(archiveBefore);
    expect(await prisma.weeklyReset.count()).toBe(0);
    expect(await passedBefore(u.auth)).toEqual([]);

    // Oyna yo'q: juma kuni ham boshlanadi, vaqt to'liq (25 daqiqa).
    const overview = (await http().get("/final-exam").set(u.auth).expect(200)).body;
    expect(overview.window).toEqual({ enforced: false, open: true, opensAt: null, closesAt: null });
    const state = (await http().post("/final-exam").set(u.auth).send({ type: "Q20" }).expect(201)).body;
    expect(state.remainingMs).toBe(25 * 60_000);

    // Env noto'g'ri — jadval o'chiq.
    process.env.WEEKLY_SCHEDULE_START = "noto'g'ri";
    at("2026-12-23T12:00:00");
    expect(await service.runScheduledDue("cron")).toEqual([]);
    expect((await http().get("/final-exam").set(u.auth).expect(200)).body.window.enforced).toBe(false);
    process.env.WEEKLY_SCHEDULE_START = START;
  });
});

describe("Shanba 01:00 — exam reset", () => {
  let u: Awaited<ReturnType<typeof newUser>>;
  let e: Awaited<ReturnType<typeof newUser>>;
  let activeId: string;

  it("random testlar va yakuniy imtihon urinishlari arxivlanib nolga tushadi; faol urinish baholanadi", async () => {
    at("2026-12-18T20:00:00");
    u = await newUser("Imtihon");
    e = await newUser("Umar", true);
    await prisma.topicTestAttempt.create({ data: { userId: u.userId, topicId: topicIds["day1-topic1"], correct: 10, total: 10, percent: 100, createdAt: T("2026-12-18T19:30:00") } });
    await seedRandom(u.userId, T("2026-12-18T19:00:00"));
    await seedExam(u.userId, "FINISHED", T("2026-12-18T10:00:00"));
    await seedExam(u.userId, "FAILED", T("2026-12-18T11:00:00"));
    // Eski qoida bilan 00:50 da boshlangan (25 daqiqa) — 01:00 da hali faol; 1 ta to'g'ri javob.
    const active = await seedExam(u.userId, "IN_PROGRESS", T("2026-12-19T00:50:00"), { 0: questions[0].correctId, 1: questions[1].optionIds[1] });
    activeId = active.id;
    // Chegaradan KEYIN (01:00:10) yakunlangan random test — bu reset'ga kirmaydi.
    await seedRandom(u.userId, T("2026-12-19T01:00:10"));
    await seedExam(e.userId, "FINISHED", T("2026-12-18T10:00:00"));
    await seedRandom(e.userId, T("2026-12-18T10:00:00"));

    at("2026-12-19T01:00:30");
    const results = await service.runScheduledDue("cron");
    expect(results.map((r) => r.weekKey)).toEqual(["exam-2026-12-19"]);
    const res = byKey(results, "exam-2026-12-19")!;
    expect(res.skipped).toBe(false);
    expect(res.counts).toMatchObject({ topicTests: 0, answers: 0, videoProgress: 0, certificates: 0 });
    expect(res.counts.finalExams).toBeGreaterThanOrEqual(3);

    expect(await live(u.userId)).toMatchObject({ topic: 1, random: 1, exams: 0 });
    const graded = await prisma.finalExamAttempt.findUniqueOrThrow({ where: { id: activeId } });
    expect(graded).toMatchObject({ status: "EXPIRED", correctCount: 1, scorePercent: 5 });
    expect(graded.archivedAt).not.toBeNull();
    expect(graded.finishedAt?.toISOString()).toBe(T("2026-12-19T01:00:30").toISOString());
    expect(await prisma.weeklyResultArchive.count({ where: { userId: u.userId, weekKey: "exam-2026-12-19", kind: "final_exam" } })).toBe(3);
    expect(await prisma.weeklyResultArchive.count({ where: { userId: u.userId, weekKey: "exam-2026-12-19", kind: "random_test" } })).toBe(1);
    // Exempt ("Umar") — tegilmaydi.
    expect(await live(e.userId)).toMatchObject({ random: 1, exams: 1 });

    const overview = (await http().get("/final-exam").set(u.auth).expect(200)).body;
    expect(overview.types[0]).toMatchObject({ type: "Q20", attemptsUsed: 0, attemptsLeft: 10, average: null });
    expect(overview.window).toEqual({ enforced: true, open: true, opensAt: null, closesAt: T("2026-12-21T22:00:00").toISOString() });
  });

  it("idempotent: qayta ishga tushsa hech narsa o'zgarmaydi", async () => {
    const archive = await prisma.weeklyResultArchive.count();
    const again = await service.runScheduledDue("catchup");
    expect(byKey(again, "exam-2026-12-19")?.skipped).toBe(true);
    expect(await prisma.weeklyResultArchive.count()).toBe(archive);
    expect(await live(u.userId)).toMatchObject({ topic: 1, random: 1, exams: 0 });
  });

  it("eski shanba 22:00 reset'i o'chiq — 12-19 22:00 da kunlik natijalar ikkinchi marta nollanmaydi", async () => {
    at("2026-12-19T22:00:30");
    expect((await service.runWeekly("cron")).skipped).toBe(true);
    await service.catchUp();
    const cron = (await http().get("/cron/weekly-reset").set({ Authorization: `Bearer ${CRON_SECRET}` }).expect(200)).body;
    expect(cron.skipped).toBe(true);
    expect(await prisma.weeklyReset.count({ where: { weekKey: { startsWith: "week-" } } })).toBe(0);
    expect(await live(u.userId)).toMatchObject({ topic: 1, random: 1 });
  });
});

describe("Dushanba 22:00 — daily reset va mavzular qulfi", () => {
  let u: Awaited<ReturnType<typeof newUser>>;
  let e: Awaited<ReturnType<typeof newUser>>;
  let examsBefore: number;

  it("reset'dan oldin: eski reset'da arxivlangan o'tishlar qulfni ochiq ushlab turadi", async () => {
    at("2026-12-20T12:00:00");
    u = await newUser("Kunlik");
    e = await newUser("UmarKunlik", true);
    for (const who of [u, e]) {
      // 12-12 dagi eski reset'da arxivlangan o'tish (tarix) va joriy o'tish.
      await prisma.topicTestAttempt.create({
        data: { userId: who.userId, topicId: topicIds["day1-topic2"], correct: 10, total: 10, percent: 100, archivedAt: T("2026-12-12T22:00:00"), archiveWeekKey: "week-2026-12-12" },
      });
      // createdAt aniq (soxtalashtirilgan vaqtga mos): aks holda haqiqiy "hozir" reset chegarasidan keyin qoladi.
      await prisma.topicTestAttempt.create({ data: { userId: who.userId, topicId: topicIds["day1-topic1"], correct: 10, total: 10, percent: 100, createdAt: T("2026-12-20T11:00:00") } });
      await prisma.lessonProgress.create({
        data: { userId: who.userId, lessonId: "day1-topic1", maxPosition: 100, watchedSeconds: 100, lastPosition: 100, completedAt: T("2026-12-20T10:00:00"), firstCompletedAt: T("2026-12-10T10:00:00") },
      });
    }
    await seedExam(u.userId, "FINISHED", T("2026-12-20T10:00:00"));
    examsBefore = (await live(u.userId)).exams;
    expect(await passedBefore(u.auth)).toEqual(["day1-topic2"]);
    // Chegaradan keyin (22:00:10) topshirilgan test — bu reset'ga kirmaydi.
    await prisma.topicTestAttempt.create({ data: { userId: u.userId, topicId: topicIds["day1-topic3"], correct: 9, total: 10, percent: 90, createdAt: T("2026-12-21T22:00:10") } });
  });

  it("kunlik testlar, video progressi nolga; ketma-ketlik qayta yopiladi (faqat kirish mavzusi ochiq); tarix saqlanadi", async () => {
    at("2026-12-21T22:00:30");
    const results = await service.runScheduledDue("cron");
    const res = byKey(results, "daily-2026-12-21")!;
    expect(res.skipped).toBe(false);
    expect(res.counts).toMatchObject({ randomTests: 0, finalExams: 0, certificates: 0 });
    expect(res.counts.topicTests).toBeGreaterThanOrEqual(1);
    expect(res.counts.videoProgress).toBeGreaterThanOrEqual(1);

    expect(await live(u.userId)).toMatchObject({ topic: 1, lessons: 0, exams: examsBefore });
    expect(await passedBefore(u.auth)).toEqual([]);
    const lesson = await prisma.lessonProgress.findFirstOrThrow({ where: { userId: u.userId, lessonId: "day1-topic1" } });
    expect(lesson).toMatchObject({ maxPosition: 0, watchedSeconds: 0, completedAt: null });
    expect(lesson.firstCompletedAt?.toISOString()).toBe(T("2026-12-10T10:00:00").toISOString());
    // Tarix o'chirilmagan: arxivdagi o'tishlar joyida.
    expect(await prisma.topicTestAttempt.count({ where: { userId: u.userId, archivedAt: { not: null }, percent: { gte: 100 } } })).toBe(2);
    expect(await prisma.weeklyResultArchive.count({ where: { userId: u.userId, weekKey: "daily-2026-12-21" } })).toBeGreaterThanOrEqual(2);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.userId } })).topicFlowGatingEnabled).toBe(true);

    // Exempt — hech narsa o'zgarmaydi, qulfi ham.
    expect(await live(e.userId)).toMatchObject({ topic: 1, lessons: 1 });
    expect(await passedBefore(e.auth)).toEqual(["day1-topic2"]);
  });

  it("idempotent: ikkinchi marta — skipped, holat o'sha", async () => {
    const again = await service.runScheduledDue("cron");
    expect(byKey(again, "daily-2026-12-21")?.skipped).toBe(true);
    expect(byKey(again, "exam-2026-12-19")?.skipped).toBe(true);
    expect(await live(u.userId)).toMatchObject({ topic: 1, lessons: 0 });
    expect(await passedBefore(u.auth)).toEqual([]);
  });
});

describe("Imtihon oynasi (HTTP)", () => {
  it("chorshanba — boshlash 403 FINAL_EXAM_CLOSED (opensAt), overview 200", async () => {
    at("2026-12-23T12:00:00");
    const w = await newUser("Chorshanba");
    const res = (await http().post("/final-exam").set(w.auth).send({ type: "Q20" }).expect(403)).body;
    expect(res).toMatchObject({ code: "FINAL_EXAM_CLOSED", opensAt: T("2026-12-26T01:00:00").toISOString() });
    const overview = (await http().get("/final-exam").set(w.auth).expect(200)).body;
    expect(overview.window).toEqual({ enforced: true, open: false, opensAt: T("2026-12-26T01:00:00").toISOString(), closesAt: null });
    expect(await prisma.finalExamAttempt.count({ where: { userId: w.userId } })).toBe(0);
  });

  it("shanba 01:00 — ochiq; kechikkan reset so'rov ichida bajariladi; to'liq 25 daqiqa", async () => {
    at("2026-12-26T01:00:00");
    const w = await newUser("Shanba");
    const state = (await http().post("/final-exam").set(w.auth).send({ type: "Q20" }).expect(201)).body;
    expect(state.remainingMs).toBe(25 * 60_000);
    expect((await prisma.weeklyReset.findUnique({ where: { weekKey: "exam-2026-12-26" } }))?.status).toBe("done");
    // Yangi haftada boshlangan urinish reset'ga kirmagan.
    expect(await prisma.finalExamAttempt.count({ where: { userId: w.userId, archivedAt: null } })).toBe(1);
  });

  it("dushanba 21:50 — urinish 22:00 da tugaydi; 22:00 dan keyin avtomatik yakunlangan, yangisi 403", async () => {
    at("2026-12-28T21:50:00");
    const w = await newUser("Dushanba");
    const state = (await http().post("/final-exam").set(w.auth).send({ type: "Q20" }).expect(201)).body;
    expect(state.remainingMs).toBe(10 * 60_000);
    const attempt = await prisma.finalExamAttempt.findFirstOrThrow({ where: { userId: w.userId } });
    expect(attempt.expiresAt.toISOString()).toBe(T("2026-12-28T22:00:00").toISOString());

    at("2026-12-28T22:00:30");
    const after = (await http().get(`/final-exam/attempts/${attempt.id}`).set(w.auth).expect(200)).body;
    expect(after.status).toBe("EXPIRED");
    const closed = (await http().post("/final-exam").set(w.auth).send({ type: "Q50" }).expect(403)).body;
    expect(closed.code).toBe("FINAL_EXAM_CLOSED");
  });
});

describe("Catch-up xatosi va parallel ishga tushish", () => {
  it("reset xato bersa — overview/start/reset-status 200/201, reset bajarilmagan qoladi va keyin tiklanadi", async () => {
    at("2027-01-02T01:00:30");
    const w = await newUser("Xato");
    await seedRandom(w.userId, T("2027-01-01T10:00:00"));
    const run = vi.spyOn(service, "run").mockRejectedValue(new Error("DB yiqildi"));
    await http().get("/final-exam").set(w.auth).expect(200);
    await http().get("/random-tests").set(w.auth).expect(200);
    await http().get("/meta/reset-status").set(w.auth).expect(200);
    const state = (await http().post("/final-exam").set(w.auth).send({ type: "Q20" }).expect(201)).body;
    expect(state.status).toBe("IN_PROGRESS");
    expect(run).toHaveBeenCalled();
    expect((await prisma.weeklyReset.findUnique({ where: { weekKey: "exam-2027-01-02" } }))?.status ?? null).not.toBe("done");
    run.mockRestore();

    const results = await service.runScheduledDue("cron");
    expect(byKey(results, "exam-2027-01-02")?.skipped).toBe(false);
    // Chegaradan keyin boshlangan urinish arxivlanmaydi; oldingi random test arxivlangan.
    expect(await live(w.userId)).toMatchObject({ random: 0, exams: 1 });
  });

  it("cron xatosi — 500 (Vercel logida ko'rinadi), nollash bajarilmaydi", async () => {
    at("2027-01-04T22:00:30");
    vi.spyOn(service, "run").mockRejectedValue(new Error("DB yiqildi"));
    const res = (await http().get("/cron/daily-reset").set({ Authorization: `Bearer ${CRON_SECRET}` }).expect(500)).body;
    expect(res.code).toBe("SCHEDULED_RESET_FAILED");
    expect((await prisma.weeklyReset.findUnique({ where: { weekKey: "daily-2027-01-04" } }))?.status ?? null).not.toBe("done");
  });

  it("uzoq cho'zilgan reset so'rovni ushlab turmaydi (budget), parallel chaqiruvlar bitta reset", async () => {
    at("2027-01-04T22:00:40");
    let release!: () => void;
    const spy = vi.spyOn(service, "runScheduledDue").mockImplementation(() => new Promise((resolve) => (release = () => resolve([]))));
    const t0 = performance.now();
    await Promise.all([service.safeCatchUp(new Date(), 50), service.safeCatchUp(new Date(), 50)]);
    expect(performance.now() - t0).toBeLessThan(2_000);
    expect(spy).toHaveBeenCalledTimes(1);
    // So'rov reset tugashini kutmasdan davom etadi.
    const w = await newUser("Uzoq");
    await http().get("/meta/reset-status").set(w.auth).expect(200);
    expect(spy).toHaveBeenCalledTimes(1);
    release();
    spy.mockRestore();
    await new Promise((r) => setTimeout(r, 20));
  });

  it("bir vaqtda ikki cron — faqat bittasi bajaradi (acquire)", async () => {
    const [a, b] = await Promise.all([service.runScheduledDue("cron"), service.runScheduledDue("catchup")]);
    const done = [byKey(a, "daily-2027-01-04"), byKey(b, "daily-2027-01-04")].filter((r) => r && !r.skipped);
    expect(done).toHaveLength(1);
    expect((await prisma.weeklyReset.findUnique({ where: { weekKey: "daily-2027-01-04" } }))?.status).toBe("done");
  });
});

describe("Admin va cron himoyasi", () => {
  it("cron endpoint'lari CRON_SECRET'siz 401", async () => {
    await http().get("/cron/exam-week-reset").expect(401);
    await http().get("/cron/daily-reset").set({ Authorization: "Bearer xato" }).expect(401);
  });

  it("jadval holati, dryRun (hech narsa o'zgarmaydi), OWNER-only va tasdiq iborasi", async () => {
    at("2027-01-05T12:00:00");
    // Soxta soat oldinga surilgan — admin sessiyasi shu vaqtda qayta ochiladi.
    admin = await adminHeaders(app, ADMIN, PASSWORD, "10.78.0.2");
    const state = (await http().get("/admin/weekly-resets/schedule").set(admin).expect(200)).body;
    expect(state).toMatchObject({ configured: true, active: true, legacyDisabled: true, start: T("2026-12-19T01:00:00").toISOString() });
    expect(state.window).toMatchObject({ enforced: true, open: false });
    expect(state.next).toEqual({ exam: T("2027-01-09T01:00:00").toISOString(), daily: T("2027-01-11T22:00:00").toISOString() });
    expect(state.last.daily).toMatchObject({ weekKey: "daily-2027-01-04", status: "done" });

    const resetsBefore = await prisma.weeklyReset.count();
    const dry = (await http().post("/admin/weekly-resets/scheduled").set(admin).send({ kind: "daily", confirm: "KUNLIKNI NOLLASH", dryRun: true }).expect(200)).body;
    expect(dry).toMatchObject({ dryRun: true, skipped: false });
    expect(await prisma.weeklyReset.count()).toBe(resetsBefore);
    await http().post("/admin/weekly-resets/scheduled").set(admin).send({ kind: "daily", confirm: "IMTIHONNI NOLLASH" }).expect(400);
    // Eski "Hozir yangilash" yangi jadvalda o'chiq.
    await http().post("/admin/weekly-resets/run").set(admin).send({ confirm: "YANGILASH" }).expect(409);

    await prisma.admin.update({ where: { login: ADMIN }, data: { role: "DEVELOPER" } });
    await http().post("/admin/weekly-resets/scheduled").set(admin).send({ kind: "exam", confirm: "IMTIHONNI NOLLASH", dryRun: true }).expect(200);
    const denied = (await http().post("/admin/weekly-resets/scheduled").set(admin).send({ kind: "exam", confirm: "IMTIHONNI NOLLASH" }).expect(403)).body;
    expect(denied.code).toBe("OWNER_ONLY");
    await prisma.admin.update({ where: { login: ADMIN }, data: { role: "OWNER" } });

    const manual = (await http().post("/admin/weekly-resets/scheduled").set(admin).send({ kind: "daily", confirm: "KUNLIKNI NOLLASH" }).expect(200)).body;
    expect(manual.skipped).toBe(false);
    expect(manual.weekKey).toMatch(/^manual-daily-/);
  });

  it("to'lov, buyurtma, obuna va sertifikat jadvallari o'zgarmagan", async () => {
    expect(await countPayments()).toEqual(paymentCounts);
  });
});

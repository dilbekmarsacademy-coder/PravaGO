import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { FinalExamType } from "@prisma/client";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService, hashToken } from "../src/auth/auth.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { WeeklyResetService } from "../src/weekly-reset/weekly-reset.service";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";

// Admin yakuniy imtihonni shaxsan ochadi (haftalik oynadan tashqari) va urinishlarni yangilaydi.
// Soat soxta (faqat Date), Asia/Tashkent (+05:00). Faqat test bazasi.

const T = (local: string) => new Date(`${local}+05:00`);
const START = "2026-12-19T01:00:00+05:00";
const SLUGS = ["day1-topic1", "day1-topic2", "day1-topic3", "day2-topic1", "day2-topic2", "day2-topic3"];
const ADMIN = "e2e-exam-access";
const PASSWORD = "Exam-Access-2026";

let app: INestApplication;
let prisma: PrismaService;
let weekly: WeeklyResetService;
let admin: Record<string, string>;
const http = () => request(app.getHttpServer());
const optionsByQuestion = new Map<string, string[]>();
const users: string[] = [];

/** Soatni suradi; admin sessiyasi eskirmasligi uchun qayta kiradi. */
async function at(local: string) {
  vi.setSystemTime(T(local));
  if (app) admin = await adminHeaders(app, ADMIN, PASSWORD, `10.79.${Math.floor(++logins / 200)}.${logins % 200}`);
}
const rid = () => randomUUID();
let logins = 0;

async function newUser(name: string) {
  const { token } = await app.get(AuthService).createAnonymousSession();
  const session = await prisma.session.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
  await prisma.user.update({ where: { id: session.userId }, data: { firstName: name, lastName: "Imtihon", registeredAt: new Date() } });
  users.push(session.userId);
  return { auth: { Authorization: `Bearer ${token}` }, userId: session.userId };
}

/** Yakunlangan urinishlar — bevosita bazaga. */
async function seedFinished(userId: string, type: FinalExamType, n: number, percent: number, startedAt: Date) {
  const total = type === "Q20" ? 20 : 50;
  for (let i = 0; i < n; i++) {
    const s = new Date(startedAt.getTime() + i * 60_000);
    await prisma.finalExamAttempt.create({
      data: { userId, type, status: "FINISHED", startedAt: s, expiresAt: new Date(s.getTime() + 30_000), finishedAt: new Date(s.getTime() + 30_000), totalQuestions: total, correctCount: Math.round((percent / 100) * total), scorePercent: percent, questions: [] },
    });
  }
}

const grant = (userId: string, body: Record<string, unknown>) => http().post(`/admin/final-exam/users/${userId}/access`).set(admin).send({ requestId: rid(), ...body });
const start = (auth: Record<string, string>, type: FinalExamType = "Q20") => http().post("/final-exam").set(auth).send({ type });
async function answerFirst(auth: Record<string, string>, attemptId: string) {
  const a = await prisma.finalExamAttempt.findUniqueOrThrow({ where: { id: attemptId } });
  const q = (a.questions as { questionId: string }[])[0];
  return http().post(`/final-exam/attempts/${attemptId}/answers`).set(auth).send({ position: 0, optionId: optionsByQuestion.get(q.questionId)![0] });
}
const typeOf = async (auth: Record<string, string>, type: FinalExamType) =>
  ((await http().get("/final-exam").set(auth).expect(200)).body.types as { type: string; attemptsUsed: number; previousAttempts: unknown[]; average: number | null; outcome: string }[]).find((t) => t.type === type)!;

beforeAll(async () => {
  process.env.PAYMENT_ENFORCED = "false";
  process.env.WEEKLY_SCHEDULE_START = START;
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  weekly = app.get(WeeklyResetService);
  await prisma.weeklyReset.deleteMany({});
  await prisma.topic.deleteMany({ where: { OR: [{ slug: { in: SLUGS } }, { kind: "course", slug: { startsWith: "day" } }] } });
  for (const slug of SLUGS) {
    const topic = await prisma.topic.create({ data: { slug, title: `Mavzu ${slug}` } });
    for (let i = 1; i <= 10; i++) {
      const q = await prisma.question.create({
        data: { topicId: topic.id, order: i, text: `Ruxsat ${slug} ${i}`, keyword: "", options: { create: [{ order: 1, text: "Ha", isCorrect: true }, { order: 2, text: "Yo'q" }] } },
        include: { options: { orderBy: { order: "asc" } } },
      });
      optionsByQuestion.set(q.id, q.options.map((o) => o.id));
    }
  }
  await createTestAdmin(prisma, ADMIN, PASSWORD);
  vi.useFakeTimers({ toFake: ["Date"] });
  // Seshanba — imtihon yopiq. O'tgan chegaralar (shanba 01:00, dushanba 22:00) bajarib qo'yiladi.
  await at("2027-01-05T10:00:00");
  await weekly.runScheduledDue("cron");
});

beforeEach(() => {
  delete process.env.FINAL_EXAM_REQUIRES_COURSE;
  process.env.PAYMENT_ENFORCED = "false";
});

afterAll(async () => {
  vi.useRealTimers();
  delete process.env.WEEKLY_SCHEDULE_START;
  await prisma.weeklyResultArchive.deleteMany({ where: { userId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.weeklyReset.deleteMany({});
  await prisma.topic.deleteMany({ where: { slug: { in: SLUGS } } });
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  await app.close();
});

describe("imtihonni shaxsan ochish", () => {
  it("yopiq kunda: ruxsatsiz — 403, ruxsatli — ochiq (yozuv va muddat), to'liq vaqt; takror bosish bir marta; admin bo'lmaganga rad", async () => {
    await at("2027-01-05T10:00:00");
    const plain = await newUser("Ruxsatsiz");
    const vip = await newUser("Ruxsatli");
    expect((await start(plain.auth).expect(403)).body.code).toBe("FINAL_EXAM_CLOSED");
    expect((await http().get("/final-exam").set(vip.auth).expect(200)).body).toMatchObject({ window: { enforced: true, open: false }, adminGrant: null });

    // Admin bo'lmagan: foydalanuvchi tokeni va sarlavhasiz so'rov rad etiladi.
    const userTry = await http().post(`/admin/final-exam/users/${vip.userId}/access`).set(plain.auth).send({ duration: "1d", requestId: rid() });
    expect([401, 403]).toContain(userTry.status);
    await http().post(`/admin/final-exam/users/${vip.userId}/access`).send({ duration: "1d", requestId: rid() }).expect((r) => expect([401, 403]).toContain(r.status));
    await http().post(`/admin/final-exam/users/${vip.userId}/refresh`).set(plain.auth).send({ types: ["Q20"], requestId: rid() }).expect((r) => expect([401, 403]).toContain(r.status));
    expect(await prisma.finalExamAccessGrant.count({ where: { userId: vip.userId } })).toBe(0);

    // Ikki marta bosish (bir xil requestId) — bitta ruxsat, bitta audit.
    const requestId = rid();
    const [a, b] = await Promise.all([
      http().post(`/admin/final-exam/users/${vip.userId}/access`).set(admin).send({ duration: "1d", requestId }),
      http().post(`/admin/final-exam/users/${vip.userId}/access`).set(admin).send({ duration: "1d", requestId }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await prisma.finalExamAccessGrant.count({ where: { userId: vip.userId } })).toBe(1);
    const audits = await prisma.auditLog.findMany({ where: { action: "final_exam.access_grant", entityId: vip.userId } });
    expect(audits).toHaveLength(1);
    expect(audits[0].after).toMatchObject({ duration: "1d", expiresAt: T("2027-01-06T10:00:00").toISOString() });
    expect(audits[0].adminId).toBeTruthy();

    const ov = (await http().get("/final-exam").set(vip.auth).expect(200)).body;
    expect(ov.window).toMatchObject({ open: true });
    expect(ov.adminGrant).toMatchObject({ expiresAt: T("2027-01-06T10:00:00").toISOString() });
    const st = (await start(vip.auth).expect(201)).body;
    expect(new Date(st.expiresAt).getTime() - Date.now()).toBe(25 * 60_000);
    await start(plain.auth).expect(403);

    const list = (await http().get("/admin/final-exam/access").set(admin).expect(200)).body.items as { user: { id: string }; grantedBy: string }[];
    expect(list.find((g) => g.user.id === vip.userId)?.grantedBy).toBeTruthy();
    const users = (await http().get("/admin/users?examAccess=granted&pageSize=100").set(admin).expect(200)).body.items as { id: string; examAccess: unknown }[];
    expect(users.map((u) => u.id)).toContain(vip.userId);
    expect(users.map((u) => u.id)).not.toContain(plain.userId);
  });

  it("muddat tugashi va yopish: yangi urinish boshlanmaydi, boshlangani oxirigacha yechiladi", async () => {
    await at("2027-01-05T11:00:00");
    const u = await newUser("Muddat");
    await grant(u.userId, { duration: "1d" }).expect(200);
    await at("2027-01-06T10:50:00");
    const attempt = (await start(u.auth).expect(201)).body;
    await at("2027-01-06T11:05:00"); // ruxsat 11:00 da tugadi
    const ans = await answerFirst(u.auth, attempt.id);
    expect(ans.status, JSON.stringify(ans.body)).toBe(200);
    await http().post(`/final-exam/attempts/${attempt.id}/finish`).set(u.auth).expect(200);
    expect((await start(u.auth, "Q50").expect(403)).body.code).toBe("FINAL_EXAM_CLOSED");

    // Yopish: faol urinish buziladi emas.
    const v = await newUser("Yopiladi");
    await grant(v.userId, { duration: "until_closed" }).expect(200);
    const a2 = (await start(v.auth).expect(201)).body;
    const r1 = (await http().post(`/admin/final-exam/users/${v.userId}/access/revoke`).set(admin).expect(200)).body;
    expect(r1).toMatchObject({ closed: true, grant: null });
    expect((await http().post(`/admin/final-exam/users/${v.userId}/access/revoke`).set(admin).expect(200)).body.closed).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: "final_exam.access_revoke", entityId: v.userId } })).toBe(1);
    expect((await answerFirst(v.auth, a2.id)).status).toBe(200);
    await http().post(`/final-exam/attempts/${a2.id}/finish`).set(v.auth).expect(200);
    await start(v.auth, "Q50").expect(403);
  });

  it("sayti yopilgan, bloklangan, tarifsiz — ochilmaydi (sabab); kurs tugatilmagan — alohida belgi bilan", async () => {
    await at("2027-01-05T12:00:00");
    const closed = await newUser("Yopilgan");
    await prisma.user.update({ where: { id: closed.userId }, data: { siteAccessBlocked: true } });
    expect((await grant(closed.userId, { duration: "3d" }).expect(409)).body).toMatchObject({ code: "FINAL_EXAM_GRANT_BLOCKED", reasons: ["SITE_CLOSED"] });
    expect((await http().get(`/admin/final-exam/users/${closed.userId}/access`).set(admin).expect(200)).body.blockers).toEqual(["SITE_CLOSED"]);

    const inactive = await newUser("Bloklangan");
    await prisma.user.update({ where: { id: inactive.userId }, data: { isActive: false } });
    expect((await grant(inactive.userId, { duration: "3d" }).expect(409)).body.reasons).toContain("ACCOUNT_BLOCKED");

    const unpaid = await newUser("Tarifsiz");
    process.env.PAYMENT_ENFORCED = "true";
    expect((await grant(unpaid.userId, { duration: "7d" }).expect(409)).body.reasons).toEqual(["NO_TARIFF"]);
    process.env.PAYMENT_ENFORCED = "false";
    expect(await prisma.finalExamAccessGrant.count({ where: { userId: { in: [closed.userId, inactive.userId, unpaid.userId] } } })).toBe(0);

    process.env.FINAL_EXAM_REQUIRES_COURSE = "true";
    const course = await newUser("Kurssiz");
    expect((await grant(course.userId, { duration: "1d" }).expect(409)).body.code).toBe("FINAL_EXAM_COURSE_NOT_FINISHED");
    await grant(course.userId, { duration: "1d", ignoreCourse: true }).expect(200);
    expect((await http().get("/final-exam").set(course.auth).expect(200)).body).toMatchObject({ unlocked: true, window: { open: true } });
    await start(course.auth).expect(201);
  });
});

describe("urinishlarni yangilash", () => {
  it("20 va 50 talik alohida; eski urinishlar va sertifikat saqlanadi; yangi o'rtacha faqat yangilaridan; tugallanmagan urinish buzilmaydi; takror bir marta", async () => {
    await at("2027-01-05T13:00:00");
    const u = await newUser("Yangilash");
    await seedFinished(u.userId, "Q20", 10, 99, T("2027-01-05T12:00:00"));
    await seedFinished(u.userId, "Q50", 3, 90, T("2027-01-05T12:20:00"));
    expect(await typeOf(u.auth, "Q20")).toMatchObject({ attemptsUsed: 10, outcome: "passed", average: 99 });
    const cert = await prisma.certificate.findFirstOrThrow({ where: { userId: u.userId, examType: "Q20" } });

    const requestId = rid();
    const r = (await http().post(`/admin/final-exam/users/${u.userId}/refresh`).set(admin).send({ types: ["Q20"], requestId }).expect(200)).body;
    expect(r.refreshed).toEqual([{ type: "Q20", previousUsed: 10, activeKept: false }]);
    expect((await http().post(`/admin/final-exam/users/${u.userId}/refresh`).set(admin).send({ types: ["Q20"], requestId }).expect(200)).body.duplicate).toBe(true);
    expect(await prisma.finalExamCountReset.count({ where: { userId: u.userId } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "final_exam.attempts_refresh", entityId: u.userId } })).toBe(1);

    const q20 = await typeOf(u.auth, "Q20");
    expect(q20).toMatchObject({ attemptsUsed: 0, average: null, outcome: "in_progress" });
    expect(q20.previousAttempts).toHaveLength(10);
    expect(await typeOf(u.auth, "Q50")).toMatchObject({ attemptsUsed: 3 });
    expect(await prisma.finalExamAttempt.count({ where: { userId: u.userId, archivedAt: null } })).toBe(13);
    expect((await http().get("/certificates").set(u.auth).expect(200)).body).toEqual(expect.arrayContaining([expect.objectContaining({ certificateNumber: cert.certificateNumber })]));
    const adminView = (await http().get(`/admin/final-exam/users/${u.userId}`).set(admin).expect(200)).body;
    const a20 = adminView.types.find((t: { type: string }) => t.type === "Q20");
    expect(a20).toMatchObject({ attemptsUsed: 0, certificate: { certificateNumber: cert.certificateNumber } });
    expect(a20.previousPeriodAttempts).toHaveLength(10);
    expect(adminView.access.types).toEqual([
      { type: "Q20", used: 0, max: 10, hasActive: false },
      { type: "Q50", used: 3, max: 10, hasActive: false },
    ]);

    // Yangi davr: 1 ta 60% urinish — o'rtacha faqat shundan.
    await at("2027-01-05T13:10:00");
    await seedFinished(u.userId, "Q20", 1, 60, new Date());
    expect(await typeOf(u.auth, "Q20")).toMatchObject({ attemptsUsed: 1, average: 60 });

    // 50 talik: tugallanmagan urinish bor — ogohlantirish (activeKept), urinish buzilmaydi.
    await at("2027-01-09T02:00:00"); // shanba — oyna ochiq
    await weekly.runScheduledDue("cron");
    const v = await newUser("Faol50");
    await seedFinished(v.userId, "Q50", 2, 80, T("2027-01-09T01:10:00"));
    const active = (await start(v.auth, "Q50").expect(201)).body;
    await at("2027-01-09T02:01:00");
    const rr = (await http().post(`/admin/final-exam/users/${v.userId}/refresh`).set(admin).send({ types: ["Q20", "Q50"], requestId: rid() }).expect(200)).body;
    expect(rr.refreshed).toEqual([
      { type: "Q20", previousUsed: 0, activeKept: false },
      { type: "Q50", previousUsed: 3, activeKept: true },
    ]);
    expect((await start(v.auth, "Q50").expect(409)).body.code).toBe("FINAL_EXAM_ACTIVE");
    expect((await answerFirst(v.auth, active.id)).status).toBe(200);
    await http().post(`/final-exam/attempts/${active.id}/finish`).set(v.auth).expect(200);
    const after = await typeOf(v.auth, "Q50");
    expect(after.attemptsUsed, JSON.stringify(after)).toBe(0);
    await start(v.auth, "Q50").expect(201);
  });
});

describe("haftalik reset", () => {
  it("ruxsat turganda va yangilangan urinishlar: shanba 01:00 arxivi avvalgidek, ikki marta emas; ruxsat saqlanadi", async () => {
    await at("2027-01-18T23:00:00"); // dushanba 22:00 dan keyin — yopiq
    await weekly.runScheduledDue("cron");
    const u = await newUser("Haftalik");
    await grant(u.userId, { duration: "until_closed" }).expect(200);
    await seedFinished(u.userId, "Q20", 4, 95, T("2027-01-18T22:30:00"));
    await http().post(`/admin/final-exam/users/${u.userId}/refresh`).set(admin).send({ types: ["Q20"], requestId: rid() }).expect(200);
    await at("2027-01-19T09:00:00");
    const live = (await start(u.auth).expect(201)).body;
    await http().post(`/final-exam/attempts/${live.id}/finish`).set(u.auth).expect(200);

    await at("2027-01-23T01:00:00"); // shanba 01:00
    await weekly.runScheduledDue("cron");
    await weekly.runScheduledDue("catchup");
    expect(await prisma.finalExamAttempt.count({ where: { userId: u.userId, archivedAt: null } })).toBe(0);
    expect(await prisma.finalExamAttempt.count({ where: { userId: u.userId } })).toBe(5);
    expect(await prisma.weeklyResultArchive.count({ where: { userId: u.userId, kind: "final_exam" } })).toBe(5);
    // Ruxsat yopilmagan; keyingi yopiq kunda ham ishlaydi.
    await at("2027-01-26T10:00:00");
    await weekly.runScheduledDue("cron");
    expect((await http().get("/final-exam").set(u.auth).expect(200)).body.adminGrant).not.toBeNull();
    await start(u.auth).expect(201);
  });
});

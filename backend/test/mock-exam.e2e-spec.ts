import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashSecret } from "../src/admin/password";
import { AppModule } from "../src/app.module";
import { MOCK_EXAM_SETTINGS_KEY } from "../src/mock-exam/mock-exam.settings";
import { PrismaService } from "../src/prisma/prisma.service";
import { WeeklyResetService } from "../src/weekly-reset/weekly-reset.service";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";

// v2 4-bosqich: "Imtihon topshirish". Vaqt serverda, bitta faol urinish, bepul limit,
// kechikkan javob rad etiladi, imtihon davomida to'g'ri javob sizmaydi, begona urinish — 404,
// haftalik/to'liq reset bu jadvallarga tegmaydi.

const SLUG = "new-e2e-mock-";
const PASSWORD = "Imtihon-Parol7";
const PHONES = { free: "+998783020001", paid: "+998783020002", other: "+998783020003" };
const ADMIN = "e2e-mockexam-admin";
const ADMIN_PASSWORD = "Mock-Exam-Admin-77";
const N = 6;

let app: INestApplication;
let prisma: PrismaService;
let groupId: string;
const auth: Record<keyof typeof PHONES, { Authorization: string }> = {} as never;
const http = () => request(app.getHttpServer());

type State = { id: string; status: string; remainingMs: number; total: number; answered: number; correct: number; passed: boolean | null; items: { answered: boolean }[]; watermark: { phone: string } };
type Q = { position: number; question: { options: { id: string }[] }; selectedOptionId: string | null };

async function setSettings(questions: number, minutes = 30, freeAttempts = 1, passCorrect = Math.min(5, questions)) {
  const value = { questions, minutes, freeAttempts, passCorrect };
  await prisma.appSetting.upsert({ where: { key: MOCK_EXAM_SETTINGS_KEY }, create: { key: MOCK_EXAM_SETTINGS_KEY, value }, update: { value } });
}

async function cleanup() {
  await prisma.user.deleteMany({ where: { phone: { in: Object.values(PHONES) } } });
  await prisma.topic.deleteMany({ where: { slug: { startsWith: SLUG } } });
  await prisma.testGroup.deleteMany({ where: { name: { startsWith: "E2E mock" } } });
  await prisma.appSetting.deleteMany({ where: { key: MOCK_EXAM_SETTINGS_KEY } });
}

/** Barcha savolga javob: `right` tasini to'g'ri (to'g'ri javob bazadan — testning o'zi biladi). */
async function answerAll(who: keyof typeof PHONES, id: string, right: number) {
  const qs = (await http().get(`/mock-exam/${id}/questions`).set(auth[who]).expect(200)).body as Q[];
  const items = await prisma.mockExamItem.findMany({ where: { attemptId: id }, orderBy: { position: "asc" } });
  for (const q of qs) {
    const correct = items[q.position].correctOptionId;
    const pick = q.position < right ? correct : q.question.options.find((o) => o.id !== correct)!.id;
    await http().post(`/mock-exam/${id}/answers`).set(auth[who]).send({ position: q.position, optionId: pick }).expect(200);
  }
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await cleanup();
  // Boshqa testlardan qolgan biletlar guruhlari savollar havzasini buzmasin.
  await prisma.testGroup.updateMany({ where: { isTickets: true }, data: { isTickets: false } });

  const tickets = await prisma.testGroup.create({ data: { name: "E2E mock biletlar", isTickets: true } });
  const other = await prisma.testGroup.create({ data: { name: "E2E mock o'xshash" } });
  groupId = tickets.id;
  for (let b = 1; b <= 2; b++) {
    await prisma.topic.create({
      data: {
        slug: `${SLUG}${b}`,
        title: `${b}-bilet`,
        kind: "collection",
        published: true,
        groupId: tickets.id,
        questions: {
          create: Array.from({ length: N / 2 }, (_, i) => ({
            order: i + 1,
            text: `Mock savol ${b}-${i}`,
            keyword: "K",
            explanation: `Izoh ${b}-${i}`,
            explanationApproved: true,
            options: { create: ["A", "B", "C"].map((t, j) => ({ order: j + 1, text: `${t} ${b}-${i}`, isCorrect: j === 0 })) },
          })),
        },
      },
    });
  }
  // Biletlar guruhidan tashqaridagi savol imtihonga tushmaydi.
  await prisma.topic.create({
    data: {
      slug: `${SLUG}other`,
      title: "Boshqa",
      kind: "collection",
      published: true,
      groupId: other.id,
      questions: { create: [{ order: 1, text: "Tashqi savol", keyword: "K", options: { create: [{ order: 1, text: "X", isCorrect: true }, { order: 2, text: "Y", isCorrect: false }] } }] },
    },
  });

  for (const [who, phone] of Object.entries(PHONES) as [keyof typeof PHONES, string][]) {
    await prisma.user.create({
      data: { phone, passwordHash: await hashSecret(PASSWORD), firstName: "Imtihon", lastName: who, registeredAt: new Date(), ...(who === "paid" ? { subscriptionUnlimited: true, subscriptionTariff: "PREMIUM" } : {}) },
    });
    const res = await http().post("/auth/login").send({ phone, password: PASSWORD }).expect(200);
    auth[who] = { Authorization: `Bearer ${(res.body as { token: string }).token}` };
  }
});

beforeEach(async () => {
  await setSettings(N);
});

afterAll(async () => {
  await cleanup();
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  await app.close();
});

describe("imtihon topshirish", () => {
  it("boshlash: savollar faqat biletlardan, takrorsiz; javob va izoh sizmaydi; suv belgisi o'zining", async () => {
    const overview = (await http().get("/mock-exam").set(auth.paid).expect(200)).body as { available: number; unlimited: boolean; settings: { questions: number } };
    expect(overview).toMatchObject({ available: N, unlimited: true });
    const s = (await http().post("/mock-exam").set(auth.paid).expect(201)).body as State;
    expect(s).toMatchObject({ status: "in_progress", total: N, answered: 0 });
    expect(s.remainingMs).toBeGreaterThan(29 * 60_000);
    expect(s.watermark.phone).toBe(PHONES.paid);

    const qs = (await http().get(`/mock-exam/${s.id}/questions`).set(auth.paid).expect(200)).body as Q[];
    expect(qs).toHaveLength(N);
    const raw = JSON.stringify(qs) + JSON.stringify(s);
    for (const leak of ["correctOptionId", "isCorrect", "explanation", "keyword", "Izoh ", "Tashqi savol", "correct\":true"]) expect(raw).not.toContain(leak);
    const items = await prisma.mockExamItem.findMany({ where: { attemptId: s.id } });
    expect(new Set(items.map((i) => i.questionId)).size).toBe(N);

    // Ikkinchi boshlash (ikkinchi qurilma) — 409, o'sha urinish id'si bilan.
    const again = await http().post("/mock-exam").set(auth.paid).expect(409);
    expect(again.body).toMatchObject({ code: "MOCK_EXAM_ACTIVE", attemptId: s.id });
    await http().post(`/mock-exam/${s.id}/finish`).set(auth.paid).expect(200);
  });

  it("parallel boshlash — faqat bitta faol urinish", async () => {
    const results = await Promise.all([1, 2, 3, 4].map(() => http().post("/mock-exam").set(auth.paid)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.code === "MOCK_EXAM_ACTIVE")).toBe(true);
    const userId = (await prisma.user.findUniqueOrThrow({ where: { phone: PHONES.paid } })).id;
    expect(await prisma.mockExamAttempt.count({ where: { userId, status: "in_progress" } })).toBe(1);
    const active = await prisma.mockExamAttempt.findFirstOrThrow({ where: { userId, status: "in_progress" } });
    await http().post(`/mock-exam/${active.id}/finish`).set(auth.paid).expect(200);
  });

  it("qayta yuklash: javoblar saqlanadi, vaqt kamayadi; javobni o'zgartirish mumkin; yakunlash — natija", async () => {
    const s = (await http().post("/mock-exam").set(auth.paid).expect(201)).body as State;
    const qs = (await http().get(`/mock-exam/${s.id}/questions`).set(auth.paid).expect(200)).body as Q[];
    await http().post(`/mock-exam/${s.id}/answers`).set(auth.paid).send({ position: 0, optionId: qs[0].question.options[0].id }).expect(200);
    await http().post(`/mock-exam/${s.id}/answers`).set(auth.paid).send({ position: 0, optionId: qs[0].question.options[1].id }).expect(200);
    await http().post(`/mock-exam/${s.id}/answers`).set(auth.paid).send({ position: 1, optionId: "boshqa-savol-varianti" }).expect(400);

    const reloaded = (await http().get(`/mock-exam/${s.id}`).set(auth.paid).expect(200)).body as State;
    expect(reloaded.items.filter((i) => i.answered)).toHaveLength(1);
    expect(reloaded.remainingMs).toBeLessThanOrEqual(s.remainingMs);
    expect(reloaded.correct).toBe(0); // imtihon davomida natija aytilmaydi
    const again = (await http().get(`/mock-exam/${s.id}/questions`).set(auth.paid).expect(200)).body as Q[];
    expect(again[0].selectedOptionId).toBe(qs[0].question.options[1].id);
    // Yakunlanmagan urinish tahlili — 409.
    await http().get(`/mock-exam/${s.id}/review`).set(auth.paid).expect(409);

    const done = (await http().post(`/mock-exam/${s.id}/finish`).set(auth.paid).expect(200)).body as State & { unanswered: number };
    expect(done.status).toBe("finished");
    expect(done.unanswered).toBe(N - 1);
    // Yakunlangandan keyin javob — 409.
    expect((await http().post(`/mock-exam/${s.id}/answers`).set(auth.paid).send({ position: 2, optionId: qs[2].question.options[0].id }).expect(409)).body.code).toBe("MOCK_EXAM_FINISHED");
  });

  it("o'tish chegarasi; tahlil: to'g'ri javob va izoh (obunachiga); natijalar va xatolar", async () => {
    const s = (await http().post("/mock-exam").set(auth.paid).expect(201)).body as State;
    await answerAll("paid", s.id, 5);
    const state = (await http().get(`/mock-exam/${s.id}`).set(auth.paid).expect(200)).body as State;
    expect(state.status).toBe("in_progress"); // hammasiga javob berilsa ham — faqat "Yakunlash" bilan
    const done = (await http().post(`/mock-exam/${s.id}/finish`).set(auth.paid).expect(200)).body as State;
    expect(done).toMatchObject({ correct: 5, passed: true });

    const review = (await http().get(`/mock-exam/${s.id}/review`).set(auth.paid).expect(200)).body as { items: { result: string; correctOptionId: string; explanation: { uz?: string; cyrl?: string } | null; question: { source: { uz: string } } }[] };
    expect(review.items.filter((i) => i.result === "wrong")).toHaveLength(1);
    expect(review.items.every((i) => i.correctOptionId && i.explanation)).toBe(true);
    expect(review.items[0].question.source.uz).toMatch(/^\d-bilet$/);

    const results = (await http().get("/mock-exam/results").set(auth.paid).expect(200)).body as { attempts: number; bestCorrect: number; averageCorrect: number; sameTotal: number | null; best: unknown };
    expect(results.attempts).toBeGreaterThanOrEqual(4);
    expect(results.bestCorrect).toBe(5);
    expect(results).toMatchObject({ sameTotal: N, best: { correct: 5, total: N, percent: Math.round((5 / N) * 100) } });
    expect(typeof (results as unknown as { averagePercent: number }).averagePercent).toBe("number");
    const mistakes = (await http().get("/mock-exam/mistakes").set(auth.paid).expect(200)).body as { exams: number; total: number; items: { result: string }[] };
    expect(mistakes.total).toBeGreaterThan(0);
    expect(mistakes.items.every((i) => i.result !== "correct")).toBe(true);
    const summary = (await http().get("/me/summary").set(auth.paid).expect(200)).body as { mistakesCount: number };
    expect(summary.mistakesCount).toBe(mistakes.total);
  });

  it("vaqt tugashi: server o'zi yakunlaydi, kechikkan javob rad etiladi", async () => {
    const s = (await http().post("/mock-exam").set(auth.other).expect(201)).body as State;
    const qs = (await http().get(`/mock-exam/${s.id}/questions`).set(auth.other).expect(200)).body as Q[];
    const items = await prisma.mockExamItem.findMany({ where: { attemptId: s.id }, orderBy: { position: "asc" } });
    await http().post(`/mock-exam/${s.id}/answers`).set(auth.other).send({ position: 0, optionId: items[0].correctOptionId }).expect(200);
    // Muddat o'tdi (vaqtni kutmasdan — bazada orqaga suriladi).
    await prisma.mockExamAttempt.update({ where: { id: s.id }, data: { deadlineAt: new Date(Date.now() - 1000), startedAt: new Date(Date.now() - 31 * 60_000) } });
    const late = await http().post(`/mock-exam/${s.id}/answers`).set(auth.other).send({ position: 1, optionId: qs[1].question.options[0].id }).expect(409);
    expect(late.body.code).toBe("MOCK_EXAM_TIME_UP");
    const state = (await http().get(`/mock-exam/${s.id}`).set(auth.other).expect(200)).body as State;
    expect(state).toMatchObject({ status: "expired", remainingMs: 0, correct: 1, passed: false });
    expect(await prisma.mockExamItem.count({ where: { attemptId: s.id, selectedOptionId: { not: null } } })).toBe(1);
  });

  it("obunasiz — 1 bepul urinish, keyin 403 MOCK_EXAM_SUBSCRIPTION_REQUIRED; izoh yopiq", async () => {
    const prev = process.env.PAYMENT_ENFORCED;
    process.env.PAYMENT_ENFORCED = "true";
    try {
    const o = (await http().get("/mock-exam").set(auth.free).expect(200)).body as { freeLeft: number; unlimited: boolean };
    expect(o).toMatchObject({ freeLeft: 1, unlimited: false });
    const s = (await http().post("/mock-exam").set(auth.free).expect(201)).body as State;
    await http().post(`/mock-exam/${s.id}/finish`).set(auth.free).expect(200);
    expect((await http().post("/mock-exam").set(auth.free).expect(403)).body.code).toBe("MOCK_EXAM_SUBSCRIPTION_REQUIRED");
    const review = (await http().get(`/mock-exam/${s.id}/review`).set(auth.free).expect(200)).body as { items: { explanation: unknown; correctOptionId: string }[] };
    expect(review.items.every((i) => i.explanation === null && i.correctOptionId)).toBe(true);
    expect(review.items.every((i) => (i as unknown as { explanationLocked: boolean }).explanationLocked)).toBe(true);
    // Admin bepul urinishlarni oshirsa — yana boshlay oladi.
    await setSettings(N, 30, 2);
    const s2 = (await http().post("/mock-exam").set(auth.free).expect(201)).body as State;
    await http().post(`/mock-exam/${s2.id}/finish`).set(auth.free).expect(200);
    } finally {
      if (prev === undefined) delete process.env.PAYMENT_ENFORCED;
      else process.env.PAYMENT_ENFORCED = prev;
    }
  });

  it("begona urinish — 404 (o'qish, javob, yakunlash, tahlil)", async () => {
    const s = (await http().post("/mock-exam").set(auth.paid).expect(201)).body as State;
    const qs = (await http().get(`/mock-exam/${s.id}/questions`).set(auth.paid).expect(200)).body as Q[];
    await http().get(`/mock-exam/${s.id}`).set(auth.other).expect(404);
    await http().get(`/mock-exam/${s.id}/questions`).set(auth.other).expect(404);
    await http().post(`/mock-exam/${s.id}/answers`).set(auth.other).send({ position: 0, optionId: qs[0].question.options[0].id }).expect(404);
    await http().post(`/mock-exam/${s.id}/finish`).set(auth.other).expect(404);
    await http().get(`/mock-exam/${s.id}/review`).set(auth.other).expect(404);
    await http().get("/mock-exam").expect(401);
    await http().post(`/mock-exam/${s.id}/finish`).set(auth.paid).expect(200);
  });

  it("takror savollar: matn+variant+rasm mazmuni bir xil — bitta; matni bir xil, rasmi boshqa — alohida; admin soni ko'radi", async () => {
    const mk = (sha: string) => prisma.mediaAsset.create({ data: { kind: "question", mime: "image/webp", width: 1, height: 1, size: 1, sha256: sha, public: true, data: Buffer.from([1]) } });
    const [a1, a2, b] = [await mk("a".repeat(64)), await mk("a".repeat(64)), await mk("b".repeat(64))];
    const topic = await prisma.topic.create({ data: { slug: `${SLUG}img`, title: "3-bilet", kind: "collection", published: true, groupId } });
    const opts = () => ({ create: [{ order: 1, text: "Ha", isCorrect: true }, { order: 2, text: "Yo'q", isCorrect: false }] });
    for (const [i, m] of [a1, a2, b].entries()) {
      await prisma.question.create({ data: { topicId: topic.id, order: i + 1, text: "Ushbu belgi nimani anglatadi?", keyword: "K", imageUrl: `http://localhost:3001/media/${m.id}.webp`, options: opts() } });
    }
    await configureAdminEnv();
    await createTestAdmin(prisma, ADMIN, ADMIN_PASSWORD);
    const admin = await adminHeaders(app, ADMIN, ADMIN_PASSWORD, "10.41.0.2");
    // N ta oddiy + 2 ta (a1 va a2 bir xil rasm, b boshqa).
    expect((await http().get("/admin/mock-exam/settings").set(admin).expect(200)).body.available).toBe(N + 2);
    expect((await http().get("/mock-exam").set(auth.paid).expect(200)).body.available).toBe(N + 2);
    await prisma.topic.delete({ where: { id: topic.id } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: [a1.id, a2.id, b.id] } } });
  });

  it("savollar yetmasa — 409, bepul urinish sarflanmaydi", async () => {
    await setSettings(N + 1);
    const before = (await http().get("/mock-exam").set(auth.other).expect(200)).body as { attemptsUsed: number };
    const res = (await http().post("/mock-exam").set(auth.other).expect(409)).body;
    expect(res).toMatchObject({ code: "MOCK_EXAM_NOT_ENOUGH", available: N, required: N + 1 });
    expect(((await http().get("/mock-exam").set(auth.other).expect(200)).body as { attemptsUsed: number }).attemptsUsed).toBe(before.attemptsUsed);
  });

  it("savollar yetmasa — 409; sozlamalar keyin o'zgarsa eski natija buzilmaydi; savol tahriri nusxaga ta'sir qilmaydi", async () => {
    await setSettings(N + 1);
    expect((await http().post("/mock-exam").set(auth.other).expect(409)).body.code).toBe("MOCK_EXAM_NOT_ENOUGH");
    await setSettings(N, 30, 1, 5);
    const s = (await http().post("/mock-exam").set(auth.other).expect(201)).body as State;
    const item = await prisma.mockExamItem.findFirstOrThrow({ where: { attemptId: s.id, position: 0 } });
    await prisma.question.update({ where: { id: item.questionId }, data: { text: "Tahrirlangan matn" } });
    await setSettings(N, 30, 1, 1);
    const qs = (await http().get(`/mock-exam/${s.id}/questions`).set(auth.other).expect(200)).body as Q[];
    expect(JSON.stringify(qs)).not.toContain("Tahrirlangan matn");
    const done = (await http().post(`/mock-exam/${s.id}/finish`).set(auth.other).expect(200)).body as State & { passCorrect: number };
    expect(done.passCorrect).toBe(5);
    expect(done.passed).toBe(false);
  });

  it("admin sozlamalari: validatsiya, audit; oddiy foydalanuvchi — 403", async () => {
    await configureAdminEnv();
    await createTestAdmin(prisma, ADMIN, ADMIN_PASSWORD);
    const admin = await adminHeaders(app, ADMIN, ADMIN_PASSWORD, "10.41.0.1");
    expect((await http().get("/admin/mock-exam/settings").set(admin).expect(200)).body).toMatchObject({ questions: N });
    await http().put("/admin/mock-exam/settings").set(admin).send({ questions: 30, minutes: 30, freeAttempts: 1, passCorrect: 31 }).expect(400);
    await http().put("/admin/mock-exam/settings").set(admin).send({ questions: 2, minutes: 30, freeAttempts: 1, passCorrect: 1 }).expect(400);
    const saved = (await http().put("/admin/mock-exam/settings").set(admin).send({ questions: 30, minutes: 30, freeAttempts: 1, passCorrect: 27 }).expect(200)).body;
    expect(saved).toEqual({ questions: 30, minutes: 30, freeAttempts: 1, passCorrect: 27 });
    expect(await prisma.auditLog.count({ where: { action: "mock_exam.settings" } })).toBeGreaterThan(0);
    await http().get("/admin/mock-exam/settings").set(auth.paid).expect(403);
  });

  it("haftalik va to'liq reset imtihon natijalari va xatolariga tegmaydi", async () => {
    const userId = (await prisma.user.findUniqueOrThrow({ where: { phone: PHONES.paid } })).id;
    const before = { attempts: await prisma.mockExamAttempt.count({ where: { userId } }), items: await prisma.mockExamItem.count({ where: { attempt: { userId } } }) };
    expect(before.attempts).toBeGreaterThan(0);
    const adminId = await createTestAdmin(prisma, ADMIN, ADMIN_PASSWORD);
    const reset = app.get(WeeklyResetService);
    await reset.manual(adminId, false);
    await reset.resetUser(userId, adminId, false);
    await reset.fullReset({ dryRun: false, adminId, weekKey: `e2e-mock-full-${Date.now()}` });
    expect(await prisma.mockExamAttempt.count({ where: { userId } })).toBe(before.attempts);
    expect(await prisma.mockExamItem.count({ where: { attempt: { userId } } })).toBe(before.items);
    const results = (await http().get("/mock-exam/results").set(auth.paid).expect(200)).body as { attempts: number };
    expect(results.attempts).toBe(before.attempts);
  });
});



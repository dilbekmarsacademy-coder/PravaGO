import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { Tariff } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashSecret } from "../src/admin/password";
import { AppModule } from "../src/app.module";
import { PUBLISHED_QUESTION_WHERE } from "../src/account/kabinet.service";
import { PrismaService } from "../src/prisma/prisma.service";

// v2, 3-bosqich: obunasiz kabinet (ochiq bo'limlar), tarif bo'yicha huquqlar
// (backendda), hisoblagichlar, profil, to'lov tarixi va parolni almashtirish.

const PHONE_PREFIX = "+99878300";
const SLUG_PREFIX = "new-e2e-v2kab-";
const LESSON = "day1-topic1";
const PASSWORD = "Kabinet-Parol7";
const DAY = 86_400_000;

let app: INestApplication;
let prisma: PrismaService;
let seq = 0;
const http = () => request(app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const nextPhone = () => `${PHONE_PREFIX}${String(++seq).padStart(4, "0")}`;

type Kind = "none" | "expired" | "standart" | "premium" | "mentor" | "manual" | "center" | "centerOff";

/** Foydalanuvchi telefon + parol bilan yaratiladi va haqiqiy login orqali token oladi. */
async function user(kind: Kind) {
  const phone = nextPhone();
  const sub = (tariff: Tariff, until: Date | null) => ({ subscriptionTariff: tariff, subscriptionUntil: until, subscriptionUnlimited: until === null });
  const data = {
    none: {},
    expired: sub("STANDART_7", new Date(Date.now() - DAY)),
    standart: sub("STANDART_14", new Date(Date.now() + 10 * DAY)),
    premium: sub("PREMIUM", null),
    mentor: sub("MENTOR", null),
    manual: { paymentStatus: "PAID" as const },
    center: { type: "CENTER" as const, login: `v2kab${seq}` },
    centerOff: { type: "CENTER" as const, login: `v2kab${seq}`, centerAccess: false },
  }[kind];
  const u = await prisma.user.create({
    data: { phone, passwordHash: await hashSecret(PASSWORD), firstName: "Kabinet", lastName: "Sinov", examStatus: "first-time", registeredAt: new Date(), ...data },
  });
  const res = await http().post("/auth/login").send({ phone, password: PASSWORD }).expect(200);
  return { id: u.id, phone, token: (res.body as { token: string }).token, auth: bearer((res.body as { token: string }).token) };
}

async function ticket(published = true) {
  seq += 1;
  const topic = await prisma.topic.create({ data: { slug: `${SLUG_PREFIX}${seq}`, title: `E2E v2 bilet ${seq}`, kind: "collection", published, sortOrder: 9500 + seq } });
  const question = await prisma.question.create({
    data: {
      topicId: topic.id,
      order: 1,
      text: "Савол",
      keyword: "KALIT",
      options: { create: [{ order: 1, text: "Йўқ", isCorrect: false }, { order: 2, text: "Ҳа", isCorrect: true }] },
    },
    include: { options: true },
  });
  return { topic, question, correctId: question.options.find((o) => o.isCorrect)!.id };
}

let bilet: Awaited<ReturnType<typeof ticket>>;

beforeAll(async () => {
  process.env.PAYMENT_ENFORCED = "true";
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await prisma.user.deleteMany({ where: { phone: { startsWith: PHONE_PREFIX } } });
  await prisma.topic.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.topic.upsert({ where: { slug: LESSON }, update: {}, create: { slug: LESSON, title: LESSON } });
  bilet = await ticket();
});

beforeEach(async () => {
  process.env.PAYMENT_ENFORCED = "true";
  await prisma.userLoginAttempt.deleteMany({});
});

afterAll(async () => {
  process.env.PAYMENT_ENFORCED = "false";
  await prisma.user.deleteMany({ where: { phone: { startsWith: PHONE_PREFIX } } });
  await prisma.topic.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.userLoginAttempt.deleteMany({});
  await app.close();
});

/** Har bir pullik endpoint: kutilgan holat kodi (va xato kodi). */
async function paidMatrix(auth: Record<string, string>) {
  const code = async (req: request.Test) => {
    const res = await req;
    return res.status === 403 ? `403 ${(res.body as { code?: string }).code}` : String(res.status);
  };
  return {
    video: await code(http().get(`/lessons/${LESSON}/video`).set(auth)),
    lessonTest: await code(http().get(`/topics/${LESSON}/questions`).set(auth)),
    ticketQuestions: await code(http().get(`/topics/${bilet.topic.slug}/questions`).set(auth)),
    checkAnswer: await code(http().post(`/questions/${bilet.question.id}/check-answer`).set(auth).send({ optionId: bilet.correctId })),
    attempt: await code(http().post(`/topics/${bilet.topic.slug}/attempts`).set(auth).send({ answers: [{ questionId: bilet.question.id, optionId: bilet.correctId }] })),
    keywords: await code(http().get(`/topics/${bilet.topic.slug}/keywords`).set(auth)),
    random: await code(http().get("/random-tests").set(auth)),
    finalExam: await code(http().get("/final-exam").set(auth)),
    certificates: await code(http().get("/certificates").set(auth)),
  };
}

const LOCKED = "403 PAYMENT_REQUIRED";

describe("tarif bo'yicha huquqlar (backendda)", () => {
  it("obunasiz, obunasi tugagan va kirishi yopilgan markaz o'quvchisi: barcha pullik endpoint 403", async () => {
    const all = (value: string) => ({ video: value, lessonTest: value, ticketQuestions: value, checkAnswer: value, attempt: value, keywords: value, random: value, finalExam: value, certificates: value });
    for (const kind of ["none", "expired"] as const) {
      expect(await paidMatrix((await user(kind)).auth), kind).toEqual(all(LOCKED));
    }
    // Markaz kirishini admin o'chirgan o'quvchi — alohida kod (to'lov sahifasi unga tegishli emas).
    expect(await paidMatrix((await user("centerOff")).auth)).toEqual(all("403 CENTER_ACCESS_DISABLED"));
  });

  it("Standart: testlar, biletlar, random, yakuniy imtihon ochiq; video 403 VIDEO_NOT_INCLUDED; kurs testi video shartisiz", async () => {
    const u = await user("standart");
    const m = await paidMatrix(u.auth);
    // Kurs testi videoga bog'lanmagan: faqat kalit so'zlar bilan tanishish sharti (o'quv oqimi) qoladi.
    expect(m).toEqual({ video: "403 VIDEO_NOT_INCLUDED", lessonTest: "403 KEYWORDS_NOT_REVIEWED", ticketQuestions: "200", checkAnswer: "200", attempt: "201", keywords: "200", random: "200", finalExam: "200", certificates: "200" });
    await http().get(`/topics/${LESSON}/keywords`).set(u.auth).expect(200);
    await http().post(`/topics/${LESSON}/keywords/viewed`).set(u.auth).expect((r) => expect(r.status).toBeLessThan(300));
    await http().get(`/topics/${LESSON}/questions`).set(u.auth).expect(200);
  });

  it("Premium, Mentor, qo'lda tasdiqlangan va markaz o'quvchisi: video ochiq, kurs testi video ko'rilgandan keyin", async () => {
    for (const kind of ["premium", "mentor", "manual", "center"] as const) {
      const m = await paidMatrix((await user(kind)).auth);
      expect(m, kind).toEqual({ video: "200", lessonTest: "403 LESSON_NOT_COMPLETED", ticketQuestions: "200", checkAnswer: "200", attempt: "201", keywords: "200", random: "200", finalExam: "200", certificates: "200" });
    }
  });

  it("GET /me: videoAccess tarifga mos", async () => {
    const expected: Record<string, { access: boolean; videoAccess: boolean }> = {
      none: { access: false, videoAccess: false },
      standart: { access: true, videoAccess: false },
      premium: { access: true, videoAccess: true },
      mentor: { access: true, videoAccess: true },
      center: { access: true, videoAccess: true },
    };
    for (const [kind, value] of Object.entries(expected)) {
      const u = await user(kind as Kind);
      expect((await http().get("/me").set(u.auth).expect(200)).body, kind).toMatchObject(value);
    }
  });
});

describe("obunasiz kabinet: ochiq bo'limlar", () => {
  it("kabinet uchun kerakli endpoint'lar ochiq va javoblarsiz", async () => {
    const u = await user("none");
    await prisma.savedQuestion.create({ data: { userId: u.id, questionId: bilet.question.id, topicId: bilet.topic.id, sourceMode: "practice" } });
    for (const path of ["/me", "/me/summary", "/me/profile", "/me/payment-history", "/collections", "/collections/groups", "/saved/count", "/auth/sessions", "/payments/tariffs"]) {
      await http().get(path).set(u.auth).expect(200);
    }
    const saved = (await http().get("/saved").set(u.auth).expect(200)).body as { items: Record<string, unknown>[] };
    expect(saved.items[0]).toMatchObject({ answerLocked: true, subscriptionRequired: true });
    expect(saved.items[0]).not.toHaveProperty("correctOptionId");
    expect(saved.items[0]).not.toHaveProperty("keyword");
    const list = JSON.stringify((await http().get("/collections").set(u.auth).expect(200)).body);
    expect(list).toContain(bilet.topic.slug);
    expect(list).not.toContain(bilet.correctId);
  });

  it("sessiyasiz — 401", async () => {
    for (const path of ["/me/summary", "/me/profile", "/me/payment-history"]) await http().get(path).expect(401);
    await http().post("/auth/password").send({ currentPassword: "a", newPassword: "b", newPasswordConfirm: "b" }).expect(401);
  });
});

describe("hisoblagichlar", () => {
  it("jami — faqat chiqarilgan savollar; sevimlilar — o'ziniki; xatolar hozircha 0", async () => {
    const u = await user("none");
    const expectedTotal = await prisma.question.count({ where: PUBLISHED_QUESTION_WHERE });
    const before = (await http().get("/me/summary").set(u.auth).expect(200)).body as { savedCount: number; mistakesCount: number; totalQuestions: number };
    expect(before).toEqual({ savedCount: 0, mistakesCount: 0, totalQuestions: expectedTotal });

    // Qoralama bilet, o'chirilgan va javobi belgilanmagan savollar hisobga kirmaydi.
    const draft = await ticket(false);
    expect(await prisma.question.count({ where: { ...PUBLISHED_QUESTION_WHERE, id: draft.question.id } })).toBe(0);
    await prisma.question.update({ where: { id: bilet.question.id }, data: { answerPending: true } });
    expect(await prisma.question.count({ where: { ...PUBLISHED_QUESTION_WHERE, id: bilet.question.id } })).toBe(0);
    await prisma.question.update({ where: { id: bilet.question.id }, data: { answerPending: false } });
    expect(await prisma.question.count({ where: { ...PUBLISHED_QUESTION_WHERE, id: bilet.question.id } })).toBe(1);

    await prisma.savedQuestion.create({ data: { userId: u.id, questionId: bilet.question.id, topicId: bilet.topic.id, sourceMode: "practice" } });
    const other = await user("none");
    expect(((await http().get("/me/summary").set(u.auth).expect(200)).body as { savedCount: number }).savedCount).toBe(1);
    expect(((await http().get("/me/summary").set(other.auth).expect(200)).body as { savedCount: number }).savedCount).toBe(0);
  });
});

describe("ommaviy kontent sonlari", () => {
  it("sessiyasiz ochiq, keshlanadi, faqat chiqarilgan biletlar va savollar", async () => {
    const res = await http().get("/meta/content-stats").expect(200);
    expect(res.headers["cache-control"]).toContain("s-maxage");
    const stats = res.body as { tickets: number; ticketQuestions: number; totalQuestions: number };
    expect(Object.keys(stats).sort()).toEqual(["ticketQuestions", "tickets", "totalQuestions"]);
    expect(stats.tickets).toBe(await prisma.topic.count({ where: { kind: "collection", published: true, deletedAt: null, questions: { some: { deletedAt: null, answerPending: false, options: { some: { isCorrect: true } } } } } }));
    expect(stats.totalQuestions).toBe(await prisma.question.count({ where: PUBLISHED_QUESTION_WHERE }));
    expect(stats.ticketQuestions).toBeLessThanOrEqual(stats.totalQuestions);
  });
});

describe("profil", () => {
  it("o'z telefoni va obuna holati; boshqa foydalanuvchiniki emas", async () => {
    const cases: [Kind, string][] = [["none", "none"], ["expired", "expired"], ["standart", "active"], ["premium", "active"], ["center", "center"]];
    for (const [kind, status] of cases) {
      const u = await user(kind);
      const res = await http().get("/me/profile").set(u.auth).expect(200);
      expect(res.headers["cache-control"]).toContain("no-store");
      expect(res.body, kind).toMatchObject({ firstName: "Kabinet", lastName: "Sinov", phone: u.phone, examStatus: "first-time", hasPassword: true, subscription: { status } });
    }
    const p = await user("premium");
    const premium = (await http().get("/me/profile").set(p.auth).expect(200)).body;
    expect(premium.subscription).toMatchObject({ tariff: "PREMIUM", unlimited: true, expiresAt: null });
  });
});

describe("to'lov tarixi", () => {
  it("faqat o'ziniki: onlayn buyurtmalar (so'mda) va qo'lda so'rovlar, yangilari tepada", async () => {
    const [u, other] = [await user("none"), await user("none")];
    await prisma.order.create({ data: { userId: u.id, provider: "PAYME", tariff: "STANDART_7", amount: 25_000_00, durationDays: 7, status: "PAID", paidAt: new Date(Date.now() - 2 * DAY), createdAt: new Date(Date.now() - 2 * DAY) } });
    await prisma.order.create({ data: { userId: u.id, provider: "CLICK", tariff: "PREMIUM", amount: 300_000_00, status: "CANCELLED", createdAt: new Date(Date.now() - DAY) } });
    await prisma.payment.create({ data: { userId: u.id, amount: 300_000, status: "PENDING" } });
    await prisma.order.create({ data: { userId: other.id, provider: "PAYME", tariff: "MENTOR", amount: 500_000_00, status: "PAID", paidAt: new Date() } });

    const list = (await http().get("/me/payment-history").set(u.auth).expect(200)).body as { method: string; amount: number; status: string; tariff: string | null }[];
    expect(list.map(({ method, amount, status, tariff }) => ({ method, amount, status, tariff }))).toEqual([
      { method: "manual", amount: 300_000, status: "pending", tariff: null },
      { method: "click", amount: 300_000, status: "cancelled", tariff: "PREMIUM" },
      { method: "payme", amount: 25_000, status: "paid", tariff: "STANDART_7" },
    ]);
    expect(JSON.stringify(list)).not.toContain("MENTOR");
  });
});

describe("parolni almashtirish", () => {
  const body = (current: string, next: string, confirm = next) => ({ currentPassword: current, newPassword: next, newPasswordConfirm: confirm });

  it("eski parol bilan; boshqa seanslar yopiladi, joriy seans qoladi", async () => {
    const u = await user("none");
    const second = (await http().post("/auth/login").send({ phone: u.phone, password: PASSWORD }).expect(200)).body as { token: string };

    expect((await http().post("/auth/password").set(u.auth).send(body("Notogri-Parol1", "Yangi-Parol9")).expect(400)).body.code).toBe("CURRENT_PASSWORD_INVALID");
    // Noto'g'ri joriy parol seansni yopmaydi.
    await http().get("/me").set(u.auth).expect(200);
    expect((await http().post("/auth/password").set(u.auth).send(body(PASSWORD, "zaif")).expect(400)).body.code).toBe("PASSWORD_WEAK");
    expect((await http().post("/auth/password").set(u.auth).send(body(PASSWORD, "Yangi-Parol9", "Boshqa-Parol9")).expect(400)).body.code).toBe("PASSWORD_MISMATCH");
    expect((await http().post("/auth/password").set(u.auth).send(body(PASSWORD, PASSWORD)).expect(400)).body.code).toBe("PASSWORD_SAME");
    await http().post("/auth/password").set(u.auth).send({ ...body(PASSWORD, "Yangi-Parol9"), userId: "x" }).expect(400);

    expect((await http().post("/auth/password").set(u.auth).send(body(PASSWORD, "Yangi-Parol9")).expect(200)).body).toEqual({ sessionsRevoked: 1 });
    await http().get("/me").set(u.auth).expect(200);
    await http().get("/me").set(bearer(second.token)).expect(401);
    await http().post("/auth/login").send({ phone: u.phone, password: PASSWORD }).expect(401);
    await http().post("/auth/login").send({ phone: u.phone, password: "Yangi-Parol9" }).expect(200);
  });

  it("5 ta xato urinishdan keyin 429; parolsiz akkaunt — 400 NO_PASSWORD", async () => {
    const u = await user("none");
    for (let i = 0; i < 5; i++) await http().post("/auth/password").set(u.auth).send(body(`Xato-Parol${i}`, "Yangi-Parol9")).expect(400);
    expect((await http().post("/auth/password").set(u.auth).send(body(PASSWORD, "Yangi-Parol9")).expect(429)).body.code).toBe("LOGIN_RATE_LIMITED");

    const anon = (await http().post("/auth/session").expect(201)).body as { token: string };
    expect((await http().post("/auth/password").set(bearer(anon.token)).send(body("Har-Qanday1", "Yangi-Parol9")).expect(400)).body.code).toBe("NO_PASSWORD");
  });
});

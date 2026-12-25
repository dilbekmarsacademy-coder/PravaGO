import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hashSecret } from "../src/admin/password";
import { AppModule } from "../src/app.module";
import { hashToken } from "../src/auth/auth.service";
import { IP_LOGIN_MAX_FAILURES, registerIpLimitPerHour } from "../src/auth/login-limits";
import { generateTemporaryPassword, passwordProblems } from "../src/common/password-policy";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";
import { PrismaService } from "../src/prisma/prisma.service";

// v2, 1-bosqich: telefon + parol bilan ro'yxatdan o'tish va kirish, bazadagi cheklov,
// faol seanslar, obunasiz foydalanuvchiga saqlangan savollar va biletlar.

const PHONE_PREFIX = "+99878100";
const SLUG_PREFIX = "new-e2e-pwauth-";
const PASSWORD = "Yaxshi-Parol7";
const ADMIN_LOGIN = "e2e-pwauth-admin";
const ADMIN_PASSWORD = "Pwauth-Admin-Pass-88";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 14; SM-A146) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36";
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

let app: INestApplication;
let prisma: PrismaService;
let seq = 0;

function http() {
  return request(app.getHttpServer());
}

function nextPhone(): string {
  seq += 1;
  return `${PHONE_PREFIX}${String(seq).padStart(4, "0")}`;
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

function registerBody(phone: string, over: Record<string, unknown> = {}) {
  return { firstName: "Aziza", lastName: "Karimova", phone, password: PASSWORD, passwordConfirm: PASSWORD, examStatus: "first-time", consent: true, ...over };
}

async function anonymousToken(): Promise<string> {
  return ((await http().post("/auth/session").expect(201)).body as { token: string }).token;
}

async function createCenter(over: { siteAccessBlocked?: boolean; isActive?: boolean; centerAccess?: boolean } = {}) {
  const phone = nextPhone();
  const user = await prisma.user.create({
    data: { type: "CENTER", phone, login: `pwauth${seq}`, passwordHash: await hashSecret(PASSWORD), firstName: "Markaz", registeredAt: new Date(), ...over },
  });
  return { ...user, phone };
}

/** Nashr qilingan bilet: bitta savol, to'g'ri javob, kalit so'z va tasdiqlangan izoh bilan. */
async function createTicket() {
  seq += 1;
  const topic = await prisma.topic.create({ data: { slug: `${SLUG_PREFIX}${seq}`, title: `E2E pwauth bilet ${seq}`, kind: "collection", published: true, sortOrder: 9000 + seq } });
  const question = await prisma.question.create({
    data: {
      topicId: topic.id,
      order: 1,
      text: "Чорраҳада ким биринчи ўтади?",
      textLatn: "Chorrahada kim birinchi o'tadi?",
      keyword: "YENGIL",
      explanation: "Енгил автомобил ўнгдан келади.",
      explanationLatn: "Yengil avtomobil o'ngdan keladi.",
      explanationApproved: true,
      options: {
        create: [
          { order: 1, text: "Трамвай", textLatn: "Tramvay", isCorrect: false },
          { order: 2, text: "Енгил автомобил", textLatn: "Yengil avtomobil", isCorrect: true },
        ],
      },
    },
    include: { options: true },
  });
  return { topic, question, correctId: question.options.find((o) => o.isCorrect)!.id };
}

/** Konsolga yozilgan hamma narsa — parol yoki token u yerga tushmasligini tekshirish uchun. */
const logged: string[] = [];
const spies: ReturnType<typeof vi.spyOn>[] = [];

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await prisma.user.deleteMany({ where: { phone: { startsWith: PHONE_PREFIX } } });
  await prisma.topic.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
});

beforeEach(async () => {
  await prisma.userLoginAttempt.deleteMany({});
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    spies.push(vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" "))));
  }
});

afterEach(() => {
  for (const s of spies.splice(0)) s.mockRestore();
  delete process.env.VERCEL;
  process.env.PAYMENT_ENFORCED = "false";
});

afterAll(async () => {
  process.env.PAYMENT_ENFORCED = "false";
  await prisma.user.deleteMany({ where: { phone: { startsWith: PHONE_PREFIX } } });
  await prisma.topic.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.userLoginAttempt.deleteMany({});
  await app.close();
});

describe("parol qoidasi", () => {
  it("8+ belgi, katta va kichik harf, raqam (har qanday alifbo)", () => {
    expect(passwordProblems(PASSWORD)).toEqual([]);
    expect(passwordProblems("Ёлкаёлка1")).toEqual([]);
    expect(passwordProblems("Ab1")).toEqual(["too_short"]);
    expect(passwordProblems("abcdefg1")).toEqual(["no_upper"]);
    expect(passwordProblems("ABCDEFG1")).toEqual(["no_lower"]);
    expect(passwordProblems("Abcdefgh")).toEqual(["no_digit"]);
    expect(passwordProblems(`A1${"a".repeat(200)}`)).toEqual(["too_long"]);
  });
});

describe("ro'yxatdan o'tish", () => {
  it("anonim seansdagi faollik saqlanadi; eski token bekor, yangi token ishlaydi; parol ochiq saqlanmaydi", async () => {
    const anon = await anonymousToken();
    const anonUser = (await prisma.session.findUniqueOrThrow({ where: { tokenHash: hashToken(anon) }, select: { userId: true } })).userId;
    const { question } = await createTicket();
    await prisma.savedQuestion.create({ data: { userId: anonUser, questionId: question.id, topicId: question.topicId, sourceMode: "practice" } });

    const phone = nextPhone();
    const local = phone.slice(4);
    const res = await http()
      .post("/auth/register")
      .set(bearer(anon))
      .set("User-Agent", ANDROID_UA)
      .send(registerBody(`+998 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5, 7)} ${local.slice(7)}`, { preferredLanguage: "ru" }))
      .expect(201);
    const token = (res.body as { token: string }).token;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
    expect(user.id).toBe(anonUser);
    expect(user).toMatchObject({ type: "SELF", firstName: "Aziza", lastName: "Karimova", examStatus: "first-time", preferredLanguage: "ru", topicFlowGatingEnabled: true });
    expect(user.registeredAt).not.toBeNull();
    expect(user.consentAt).not.toBeNull();
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(user)).not.toContain(PASSWORD);
    expect(await prisma.savedQuestion.count({ where: { userId: anonUser } })).toBe(1);

    await http().get("/me").set(bearer(anon)).expect(401);
    const me = await http().get("/me").set(bearer(token)).expect(200);
    expect(me.body).toMatchObject({ registered: true, type: "SELF" });
    expect(me.body.registeredAt).toBe(user.registeredAt!.toISOString());

    // Shu telefon + parol bilan boshqa qurilmadan kirish.
    const login = await http().post("/auth/login").set("User-Agent", IPHONE_UA).send({ phone: `998${local}`, password: PASSWORD }).expect(200);
    await http().get("/me").set(bearer((login.body as { token: string }).token)).expect(200);

    const attempts = await prisma.userLoginAttempt.findMany({});
    expect(JSON.stringify(attempts)).not.toContain(PASSWORD);
    expect(logged.join("\n")).not.toContain(PASSWORD);
    expect(logged.join("\n")).not.toContain(token);
  });

  it("seanssiz ham ro'yxatdan o'tadi (yangi akkaunt)", async () => {
    const phone = nextPhone();
    const res = await http().post("/auth/register").send(registerBody(phone, { examStatus: "license-revoked" })).expect(201);
    expect(res.body).toMatchObject({ type: "SELF" });
    const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
    expect(user).toMatchObject({ lastName: "Karimova", examStatus: "license-revoked", leaderboardHidden: false }); // oynada reyting izohi bor
    await http().get("/me").set(bearer((res.body as { token: string }).token)).expect(200);
  });

  it("validatsiya: telefon, parol qoidasi, tasdiq, rozilik, ortiqcha maydon", async () => {
    const phone = nextPhone();
    const code = async (body: Record<string, unknown>, status = 400) => (await http().post("/auth/register").send(body).expect(status)).body as { code?: string; problems?: string[]; message: unknown };
    expect((await code(registerBody("+7 901 234 56 78"))).code).toBe("PHONE_INVALID");
    expect((await code(registerBody(phone, { passwordConfirm: "Boshqa-Parol7" }))).code).toBe("PASSWORD_MISMATCH");
    const weak = await code(registerBody(phone, { password: "parol", passwordConfirm: "parol" }));
    expect(weak).toMatchObject({ code: "PASSWORD_WEAK", problems: ["too_short", "no_upper", "no_digit"] });
    await code(registerBody(phone, { consent: false }));
    await code(registerBody(phone, { examStatus: "boshqa" }));
    await code(registerBody(phone, { firstName: "" }));
    // Familiya majburiy.
    await code(registerBody(phone, { lastName: "" }));
    await code(registerBody(phone, { lastName: undefined }));
    await code(registerBody(phone, { role: "admin" }));
    await code(registerBody(phone, { age: 20 }));
    expect(await prisma.user.count({ where: { phone } })).toBe(0);
  });

  it("band raqam: 409 PHONE_TAKEN; parolsiz mavjud akkauntga parol HECH QACHON qo'yilmaydi", async () => {
    // Eski oqimda ro'yxatdan o'tgan (parolsiz) foydalanuvchi — hatto o'z qurilmasidan ham.
    const legacyToken = await anonymousToken();
    const legacyPhone = nextPhone();
    await http().post("/me/register").set(bearer(legacyToken)).send({ firstName: "Eski", lastName: "Foydalanuvchi", age: 30, phone: legacyPhone, examStatus: "first-time", consent: true }).expect(200);
    for (const headers of [{}, bearer(legacyToken)]) {
      const res = await http().post("/auth/register").set(headers).send(registerBody(legacyPhone)).expect(409);
      expect(res.body).toMatchObject({ code: "PHONE_TAKEN" });
    }
    const legacy = await prisma.user.findUniqueOrThrow({ where: { phone: legacyPhone } });
    expect(legacy.passwordHash).toBeNull();
    // Parolsiz akkauntga kirib bo'lmaydi — xabar noto'g'ri raqam bilan bir xil.
    const noPassword = await http().post("/auth/login").send({ phone: legacyPhone, password: PASSWORD }).expect(401);
    const unknown = await http().post("/auth/login").send({ phone: nextPhone(), password: PASSWORD }).expect(401);
    expect(noPassword.body).toEqual(unknown.body);

    // Markaz o'quvchisining raqami va parolli akkaunt raqami ham band.
    const center = await createCenter();
    expect((await http().post("/auth/register").send(registerBody(center.phone)).expect(409)).body.code).toBe("PHONE_TAKEN");
    const before = (await prisma.user.findUniqueOrThrow({ where: { id: center.id } })).passwordHash;
    expect((await prisma.user.findUniqueOrThrow({ where: { id: center.id } })).passwordHash).toBe(before);

    const phone = nextPhone();
    await http().post("/auth/register").send(registerBody(phone)).expect(201);
    const second = await http().post("/auth/register").send(registerBody(phone, { password: "Boshqa-Parol9", passwordConfirm: "Boshqa-Parol9" })).expect(409);
    expect(second.body.code).toBe("PHONE_TAKEN");
    await http().post("/auth/login").send({ phone, password: "Boshqa-Parol9" }).expect(401);
    await http().post("/auth/login").send({ phone, password: PASSWORD }).expect(200);
  });

  it("cheklov: bitta raqamga 15 daqiqada 5 ta urinish; IP bo'yicha soatlik chegara (bazada)", async () => {
    const phone = nextPhone();
    await http().post("/auth/register").send(registerBody(phone)).expect(201);
    for (let i = 0; i < 4; i++) await http().post("/auth/register").send(registerBody(phone)).expect(409);
    const limited = await http().post("/auth/register").send(registerBody(phone)).expect(429);
    expect(limited.body.code).toBe("REGISTER_RATE_LIMITED");

    // IP: Vercel'dagi kabi sarlavha bilan — boshqa IP'ga ta'sir qilmaydi.
    process.env.VERCEL = "1";
    const ip = { "x-vercel-forwarded-for": "203.0.113.50" };
    await prisma.userLoginAttempt.deleteMany({});
    // Validatsiyadan o'tmagan so'rov (400) urinish sifatida yozilmaydi.
    await http().post("/auth/register").set(ip).send(registerBody(nextPhone(), { password: "x", passwordConfirm: "x" })).expect(400);
    expect(await prisma.userLoginAttempt.count({ where: { ip: "203.0.113.50" } })).toBe(0);
    // Standart chegara — soatiga 100 (REGISTER_IP_MAX_PER_HOUR); testda 20 ga tushiriladi.
    process.env.REGISTER_LIMIT_PER_IP_HOUR = "20";
    try {
      for (let i = 0; i < 20; i++) await http().post("/auth/register").set(ip).send(registerBody(nextPhone())).expect(201);
      // Soat oynasi: 20 daqiqa oldingi urinishlar ham hisobda (telefon oynasidan kattaroq).
      await prisma.userLoginAttempt.updateMany({ where: { ip: "203.0.113.50" }, data: { createdAt: new Date(Date.now() - 20 * 60_000) } });
      expect((await http().post("/auth/register").set(ip).send(registerBody(nextPhone())).expect(429)).body.code).toBe("REGISTER_RATE_LIMITED");
      await http().post("/auth/register").set({ "x-vercel-forwarded-for": "203.0.113.51" }).send(registerBody(nextPhone())).expect(201);
      // Bir soatdan eski urinishlar hisobga kirmaydi.
      await prisma.userLoginAttempt.updateMany({ where: { ip: "203.0.113.50" }, data: { createdAt: new Date(Date.now() - 61 * 60_000) } });
      await http().post("/auth/register").set(ip).send(registerBody(nextPhone())).expect(201);
    } finally {
      process.env.REGISTER_LIMIT_PER_IP_HOUR = "100000";
    }
    expect(registerIpLimitPerHour()).toBe(100000);
    delete process.env.REGISTER_LIMIT_PER_IP_HOUR;
    expect(registerIpLimitPerHour()).toBe(100);
    process.env.REGISTER_LIMIT_PER_IP_HOUR = "100000";
  });
});

describe("telefon + parol bilan kirish", () => {
  it("noto'g'ri telefon va noto'g'ri parol — bir xil javob", async () => {
    const phone = nextPhone();
    await http().post("/auth/register").send(registerBody(phone)).expect(201);
    const wrongPassword = await http().post("/auth/login").send({ phone, password: "Notogri-Parol1" }).expect(401);
    const wrongPhone = await http().post("/auth/login").send({ phone: nextPhone(), password: PASSWORD }).expect(401);
    const badFormat = await http().post("/auth/login").send({ phone: "12345", password: PASSWORD }).expect(401);
    expect(wrongPassword.body).toEqual({ statusCode: 401, code: "INVALID_CREDENTIALS", message: "Telefon yoki parol noto'g'ri" });
    expect(wrongPhone.body).toEqual(wrongPassword.body);
    expect(badFormat.body).toEqual(wrongPassword.body);
    await http().post("/auth/login").send({ phone, password: PASSWORD, login: "x" }).expect(400);
  });

  it("cheklov: bitta raqamga 5 ta xato → 429 (to'g'ri parol bilan ham); IP bo'yicha 15 daqiqada 100 ta", async () => {
    const phone = nextPhone();
    await http().post("/auth/register").send(registerBody(phone)).expect(201);
    for (let i = 0; i < 5; i++) await http().post("/auth/login").send({ phone, password: `Xato-Parol${i}` }).expect(401);
    expect((await http().post("/auth/login").send({ phone, password: PASSWORD }).expect(429)).body.code).toBe("LOGIN_RATE_LIMITED");

    await prisma.userLoginAttempt.deleteMany({});
    process.env.VERCEL = "1";
    const ip = { "x-vercel-forwarded-for": "198.51.100.7" };
    expect(IP_LOGIN_MAX_FAILURES).toBe(100);
    // 99 ta xato — hali kira oladi (mobil operator ortidagi boshqa foydalanuvchi).
    for (let i = 0; i < 99; i++) await prisma.userLoginAttempt.create({ data: { login: `phone:+99878166${String(i).padStart(4, "0")}`, ip: "198.51.100.7", success: false, reason: "bad_credentials" } });
    await http().post("/auth/login").set(ip).send({ phone, password: PASSWORD }).expect(200);
    await http().post("/auth/login").set(ip).send({ phone: nextPhone(), password: PASSWORD }).expect(401);
    await http().post("/auth/login").set(ip).send({ phone, password: PASSWORD }).expect(429);
    // Markaz logini ham shu IP hisobini ko'radi.
    const center = await createCenter();
    await http().post("/auth/center/login").set(ip).send({ phone: center.phone, login: center.login, password: PASSWORD }).expect(429);
    await http().post("/auth/login").set({ "x-vercel-forwarded-for": "198.51.100.8" }).send({ phone, password: PASSWORD }).expect(200);
  });

  it("ro'yxatdan o'tish urinishlari markaz sinfining kirish hisobiga tushmaydi", async () => {
    const center = await createCenter();
    for (let i = 0; i < 25; i++) await prisma.userLoginAttempt.create({ data: { login: `register:+99878177${String(i).padStart(4, "0")}`, ip: "::ffff:127.0.0.1", success: false, reason: "phone_taken" } });
    for (let i = 0; i < 25; i++) await prisma.userLoginAttempt.create({ data: { login: `register:+99878177${String(i).padStart(4, "0")}`, ip: "127.0.0.1", success: false, reason: "phone_taken" } });
    await http().post("/auth/login").send({ phone: center.phone, password: PASSWORD }).expect(200);
    await http().post("/auth/center/login").send({ phone: center.phone, login: center.login, password: PASSWORD }).expect(200);
  });
});

describe("markaz o'quvchisi: login maydonisiz", () => {
  it("telefon + parol bilan kiradi; ikkinchi qurilma birinchisini chiqaradi", async () => {
    const center = await createCenter();
    const first = (await http().post("/auth/login").set("User-Agent", ANDROID_UA).send({ phone: center.phone, password: PASSWORD }).expect(200)).body.token as string;
    await http().get("/me").set(bearer(first)).expect(200);
    const second = (await http().post("/auth/login").set("User-Agent", IPHONE_UA).send({ phone: center.phone, password: PASSWORD }).expect(200)).body.token as string;
    expect((await http().get("/me").set(bearer(first)).expect(401)).body.code).toBe("SESSION_REPLACED");
    await http().get("/me").set(bearer(second)).expect(200);
    // Eski yo'l (telefon + login + parol) ham ishlaydi va yana bitta qurilma qoidasi.
    const third = (await http().post("/auth/center/login").send({ phone: center.phone, login: center.login, password: PASSWORD }).expect(200)).body.token as string;
    expect((await http().get("/me").set(bearer(second)).expect(401)).body.code).toBe("SESSION_REPLACED");
    await http().get("/me").set(bearer(third)).expect(200);
  });

  it("bloklangan o'quvchi: to'g'ri parol bilan ham 403 SITE_CLOSED; faolsiz — 403 ACCOUNT_INACTIVE", async () => {
    const blocked = await createCenter({ siteAccessBlocked: true });
    expect((await http().post("/auth/login").send({ phone: blocked.phone, password: PASSWORD }).expect(403)).body.code).toBe("SITE_CLOSED");
    // Noto'g'ri parol bilan — oddiy 401 (blok holati bilinmaydi).
    await http().post("/auth/login").send({ phone: blocked.phone, password: "Xato-Parol1" }).expect(401);
    const inactive = await createCenter({ isActive: false });
    expect((await http().post("/auth/login").send({ phone: inactive.phone, password: PASSWORD }).expect(403)).body.code).toBe("ACCOUNT_INACTIVE");
    expect(await prisma.session.count({ where: { userId: { in: [blocked.id, inactive.id] } } })).toBe(0);
  });
});

describe("faol seanslar", () => {
  it("ro'yxat, joriy seans belgisi, boshqa qurilmani va o'zini yopish; begona seans — 404", async () => {
    const phone = nextPhone();
    const a = (await http().post("/auth/register").set("User-Agent", ANDROID_UA).send(registerBody(phone)).expect(201)).body.token as string;
    const b = (await http().post("/auth/login").set("User-Agent", IPHONE_UA).send({ phone, password: PASSWORD }).expect(200)).body.token as string;

    const list = (await http().get("/auth/sessions").set(bearer(a)).expect(200)).body as { id: string; device: string; current: boolean; createdAt: string; lastSeenAt: string }[];
    expect(list).toHaveLength(2);
    expect(list.filter((s) => s.current)).toHaveLength(1);
    expect(list.map((s) => s.device).sort()).toEqual(["Android · Chrome", "iPhone · Safari"]);
    // Faqat shu maydonlar: token, xesh, IP va User-Agent qaytmaydi.
    for (const s of list) expect(Object.keys(s).sort()).toEqual(["browser", "createdAt", "current", "device", "deviceType", "id", "lastSeenAt", "os"]);

    const other = list.find((s) => !s.current)!;
    await http().post(`/auth/sessions/${other.id}/revoke`).set(bearer(a)).expect(204);
    await http().get("/me").set(bearer(b)).expect(401);
    await http().get("/me").set(bearer(a)).expect(200);

    // Boshqa foydalanuvchining seansi.
    const stranger = (await http().post("/auth/register").send(registerBody(nextPhone())).expect(201)).body.token as string;
    const strangerSession = ((await http().get("/auth/sessions").set(bearer(stranger)).expect(200)).body as { id: string }[])[0];
    await http().post(`/auth/sessions/${strangerSession.id}/revoke`).set(bearer(a)).expect(404);
    await http().get("/me").set(bearer(stranger)).expect(200);
    await http().post("/auth/sessions/not-a-uuid/revoke").set(bearer(a)).expect(400);

    const current = list.find((s) => s.current)!;
    await http().post(`/auth/sessions/${current.id}/revoke`).set(bearer(a)).expect(204);
    await http().get("/me").set(bearer(a)).expect(401);
    await http().get("/auth/sessions").expect(401);
  });

  it("markaz o'quvchisida faqat amaldagi (yagona) seans ko'rinadi; uni yopish faol seansni bo'shatadi", async () => {
    const center = await createCenter();
    await http().post("/auth/login").send({ phone: center.phone, password: PASSWORD }).expect(200);
    const token = (await http().post("/auth/login").set("User-Agent", IPHONE_UA).send({ phone: center.phone, password: PASSWORD }).expect(200)).body.token as string;
    const list = (await http().get("/auth/sessions").set(bearer(token)).expect(200)).body as { id: string; current: boolean }[];
    expect(list).toEqual([expect.objectContaining({ current: true, device: "iPhone · Safari" })]);
    await http().post(`/auth/sessions/${list[0].id}/revoke`).set(bearer(token)).expect(204);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: center.id } })).activeSessionId).toBeNull();
  });
});

describe("obunasiz foydalanuvchi (PAYMENT_ENFORCED=true)", () => {
  it("biletlar ro'yxati ochiq, savollari yopiq; saqlangan savolda javob, kalit so'z va izoh yo'q", async () => {
    const { topic, question, correctId } = await createTicket();
    const phone = nextPhone();
    const token = (await http().post("/auth/register").send(registerBody(phone)).expect(201)).body.token as string;
    const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
    await prisma.savedQuestion.create({ data: { userId: user.id, questionId: question.id, topicId: topic.id, sourceMode: "practice" } });
    process.env.PAYMENT_ENFORCED = "true";

    const list = (await http().get("/collections").set(bearer(token)).expect(200)).body as { slug: string; questionCount: number }[];
    expect(list.find((c) => c.slug === topic.slug)).toMatchObject({ questionCount: 1 });
    const groups = (await http().get("/collections/groups").set(bearer(token)).expect(200)).body as { tests: { slug: string }[] }[];
    expect(groups.flatMap((g) => g.tests.map((t) => t.slug))).toContain(topic.slug);
    expect(JSON.stringify(list)).not.toContain(correctId);

    expect((await http().get(`/topics/${topic.slug}/questions`).set(bearer(token)).expect(403)).body.code).toBe("PAYMENT_REQUIRED");
    expect((await http().post(`/questions/${question.id}/check-answer`).set(bearer(token)).send({ optionId: correctId }).expect(403)).body.code).toBe("PAYMENT_REQUIRED");

    const saved = (await http().get("/saved").set(bearer(token)).expect(200)).body as { items: Record<string, unknown>[] };
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toMatchObject({ answerLocked: true, subscriptionRequired: true });
    for (const key of ["correctOptionId", "keyword", "keywords", "explanation"]) expect(saved.items[0]).not.toHaveProperty(key);
    expect(JSON.stringify(saved.items[0])).not.toContain("o'ngdan keladi");
    const practice = (await http().get("/saved/practice").set(bearer(token)).expect(200)).body as unknown[];
    expect(JSON.stringify(practice)).not.toContain("isCorrect");

    // Obuna bilan — javoblar qaytadi.
    await prisma.user.update({ where: { id: user.id }, data: { subscriptionUntil: new Date(Date.now() + 86_400_000) } });
    const paid = (await http().get("/saved").set(bearer(token)).expect(200)).body as { items: Record<string, unknown>[] };
    expect(paid.items[0]).toMatchObject({ answerLocked: false, correctOptionId: correctId });
    expect(paid.items[0]).not.toHaveProperty("subscriptionRequired");
    await http().get(`/topics/${topic.slug}/questions`).set(bearer(token)).expect(200);
  });

  it("yopilmagan markaz o'quvchisi — faol obunaga teng; huquqi yopilsa javoblar yo'q", async () => {
    const { topic, question, correctId } = await createTicket();
    const center = await createCenter();
    await prisma.savedQuestion.create({ data: { userId: center.id, questionId: question.id, topicId: topic.id, sourceMode: "practice" } });
    const token = (await http().post("/auth/login").send({ phone: center.phone, password: PASSWORD }).expect(200)).body.token as string;
    process.env.PAYMENT_ENFORCED = "true";
    await http().get(`/topics/${topic.slug}/questions`).set(bearer(token)).expect(200);
    expect(((await http().get("/saved").set(bearer(token)).expect(200)).body as { items: Record<string, unknown>[] }).items[0]).toMatchObject({ correctOptionId: correctId });

    await prisma.user.update({ where: { id: center.id }, data: { centerAccess: false } });
    const closed = ((await http().get("/saved").set(bearer(token)).expect(200)).body as { items: Record<string, unknown>[] }).items[0];
    expect(closed).toMatchObject({ answerLocked: true, subscriptionRequired: true });
    expect(closed).not.toHaveProperty("correctOptionId");
    await http().get("/collections").set(bearer(token)).expect(200);
  });
});

describe("admin: oddiy foydalanuvchiga vaqtinchalik parol", () => {
  it("parol bir marta qaytadi, eski seanslar yopiladi, audit logda parol yo'q; markaz o'quvchisi va ro'yxatdan o'tmagan — 400", async () => {
    for (let i = 0; i < 200; i++) expect(passwordProblems(generateTemporaryPassword())).toEqual([]);
    await configureAdminEnv();
    await createTestAdmin(prisma, ADMIN_LOGIN, ADMIN_PASSWORD);
    const admin = await adminHeaders(app, ADMIN_LOGIN, ADMIN_PASSWORD, "10.40.0.1");

    // Eski oqimda (parolsiz) ro'yxatdan o'tgan foydalanuvchi.
    const device = await anonymousToken();
    const phone = nextPhone();
    await http().post("/me/register").set(bearer(device)).send({ firstName: "Parolsiz", lastName: "Foydalanuvchi", age: 30, phone, examStatus: "first-time", consent: true }).expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
    // Eski oynada reyting izohi yo'q — standart yashirin; taklif versiyasi yangi.
    expect(user).toMatchObject({ leaderboardHidden: true, offerVersion: "2026-12-24" });
    const inFilter = async (password: string) => {
      const list = (await http().get("/admin/users").query({ q: phone, ...(password ? { password } : {}) }).set(admin).expect(200)).body as { total: number; items: Record<string, unknown>[] };
      expect(JSON.stringify(list)).not.toContain("passwordHash");
      return list;
    };
    expect((await inFilter("none")).items).toMatchObject([{ id: user.id, hasPassword: false }]);
    await http().get("/admin/users?password=xato").set(admin).expect(400);
    // Telefon bo'yicha bloklangan bo'lsa ham — admin parol bergach darhol kira oladi.
    for (let i = 0; i < 5; i++) await http().post("/auth/login").send({ phone, password: `Xato-Parol${i}` }).expect(401);

    const res = await http().post(`/admin/users/${user.id}/temp-password`).set(admin).expect(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    const { password, sessionsRevoked } = res.body as { password: string; sessionsRevoked: number };
    expect(passwordProblems(password)).toEqual([]);
    expect((await inFilter("none")).total).toBe(0);
    expect((await inFilter("")).items).toMatchObject([{ hasPassword: true }]);
    expect(sessionsRevoked).toBe(1);
    await http().get("/me").set(bearer(device)).expect(401);
    const login = await http().post("/auth/login").send({ phone, password }).expect(200);
    const temp = bearer((login.body as { token: string }).token);

    // Vaqtinchalik parol bilan: yangi parol qo'yilmaguncha faqat /me, parol almashtirish va chiqish ochiq.
    expect(((await http().get("/me").set(temp).expect(200)).body as { mustChangePassword: boolean }).mustChangePassword).toBe(true);
    for (const path of ["/me/summary", "/me/profile", "/saved", "/collections/groups", "/auth/sessions"]) {
      expect((await http().get(path).set(temp).expect(403)).body.code, path).toBe("PASSWORD_CHANGE_REQUIRED");
    }
    await http().get("/meta/content-stats").set(temp).expect(200);
    // Joriy parol so'ralmaydi, lekin yangi parol talablari va tasdig'i tekshiriladi.
    expect((await http().post("/auth/password").set(temp).send({ newPassword: "qisqa", newPasswordConfirm: "qisqa" }).expect(400)).body.code).toBe("PASSWORD_WEAK");
    expect((await http().post("/auth/password").set(temp).send({ newPassword: password, newPasswordConfirm: password }).expect(400)).body.code).toBe("PASSWORD_SAME");
    await http().post("/auth/password").set(temp).send({ newPassword: "Yangi-Doimiy9", newPasswordConfirm: "Yangi-Doimiy9" }).expect(200);
    expect(((await http().get("/me").set(temp).expect(200)).body as { mustChangePassword: boolean }).mustChangePassword).toBe(false);
    await http().get("/me/summary").set(temp).expect(200);
    // Endi oddiy almashtirish — joriy parolsiz bo'lmaydi.
    expect((await http().post("/auth/password").set(temp).send({ newPassword: "Boshqa-Parol8", newPasswordConfirm: "Boshqa-Parol8" }).expect(400)).body.code).toBe("CURRENT_PASSWORD_INVALID");
    await http().post("/auth/login").send({ phone, password }).expect(401);
    // O'zi ro'yxatdan o'tib qo'ygan parol (bot havolasi kabi) majburiy almashtirishga tushmaydi.
    expect((await prisma.user.findUniqueOrThrow({ where: { phone } })).passwordMustChange).toBe(false);

    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "user.temp_password_set", entityId: user.id } });
    expect(JSON.stringify(log)).not.toContain(password);
    expect(log.after).toEqual({ sessionsRevoked: 1 });
    // Parol boshqa hech qayerda qaytmaydi.
    const detail = await http().get(`/admin/users/${user.id}`).set(admin).expect(200);
    expect(JSON.stringify(detail.body)).not.toContain(password);

    const center = await createCenter();
    expect((await http().post(`/admin/users/${center.id}/temp-password`).set(admin).expect(400)).body.code).toBe("CENTER_STUDENT");
    const anonUser = (await prisma.session.findUniqueOrThrow({ where: { tokenHash: hashToken(await anonymousToken()) } })).userId;
    expect((await http().post(`/admin/users/${anonUser}/temp-password`).set(admin).expect(400)).body.code).toBe("NOT_REGISTERED");
    await http().post(`/admin/users/00000000-0000-4000-8000-000000000000/temp-password`).set(admin).expect(404);
    // Foydalanuvchi sessiyasi bilan — yo'q.
    await http().post(`/admin/users/${user.id}/temp-password`).set(bearer(device)).expect(403);
    await prisma.admin.deleteMany({ where: { login: ADMIN_LOGIN } });
  });
});

describe("Vercel build himoyasi", () => {
  it("migratsiya va seed faqat production'da yoki staging bayrog'i bilan", async () => {
    const { shouldMigrate } = (await import("../scripts/vercel-build.mjs")) as { shouldMigrate: (env: Record<string, string | undefined>) => boolean };
    expect(shouldMigrate({ VERCEL_ENV: "production" })).toBe(true);
    expect(shouldMigrate({ VERCEL_ENV: "preview" })).toBe(false);
    expect(shouldMigrate({ VERCEL_ENV: "development" })).toBe(false);
    expect(shouldMigrate({})).toBe(false);
    expect(shouldMigrate({ VERCEL_ENV: "preview", STAGING_DB_MIGRATIONS: "true" })).toBe(true);
    expect(shouldMigrate({ VERCEL_ENV: "preview", STAGING_DB_MIGRATIONS: "1" })).toBe(false);
  });

  it("migratsiya (UNPOOLED) va ilova (DATABASE_URL) bitta bazaga qaraydi, aks holda deploy to'xtaydi", async () => {
    const { sameDatabase } = (await import("../scripts/vercel-build.mjs")) as { sameDatabase: (pooled?: string, direct?: string) => boolean };
    const pooled = "postgresql://u:p@ep-a-pooler.eu.neon.tech/db?sslmode=require";
    expect(sameDatabase(pooled, "postgresql://u:p@ep-a.eu.neon.tech/db?sslmode=require")).toBe(true);
    expect(sameDatabase(pooled, "postgresql://u:p@ep-b.eu.neon.tech/db")).toBe(false);
    expect(sameDatabase(pooled, "postgresql://u:p@ep-a.eu.neon.tech/boshqa")).toBe(false);
    expect(sameDatabase(pooled, pooled)).toBe(false);
    expect(sameDatabase(pooled, undefined)).toBe(false);
  });
});

describe("eski yo'llar buzilmagan", () => {
  it("anonim seans, /me/register va admin kirishi avvalgidek", async () => {
    const token = await anonymousToken();
    await http().get("/me").set(bearer(token)).expect(200);
    await http().post("/me/register").set(bearer(token)).send({ firstName: "Eski", lastName: "Oqim", age: 25, phone: nextPhone(), examStatus: "failed-before", consent: true }).expect(200);
    // Admin kirishi — alohida yo'l, foydalanuvchi parol kirishi unga ta'sir qilmaydi.
    await http().post("/admin/auth/login").send({ login: "yoq-admin", password: PASSWORD }).expect((res) => expect([401, 403]).toContain(res.status));
  });
});

import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashSecret } from "../src/admin/password";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { BOT_RATE_PER_MINUTE } from "../src/telegram/telegram-bot.service";
import { BOT_TEXTS } from "../src/telegram/telegram.texts";

// v2 6-bosqich: Telegram bot. Telegram API — soxta lokal server (haqiqiy Telegram'ga so'rov ketmaydi).

const SECRET = "e2e-webhook-secret-0123456789";
const CHANNEL = "-1001111111111";
const GROUP = "-1002222222222";
const PASSWORD = "Telegram-Parol7";
const PHONES = { fresh: "+998783040001", taken: "+998783040002", blocked: "+998783040003", legacy: "+998783040004", referrer: "+998783040005", other: "+998783040006" };
const T = BOT_TEXTS["uz-latn"];

interface Call { method: string; body: Record<string, unknown> }
let calls: Call[] = [];
/** Telegram user_id → a'zo bo'lgan chatlar. */
const members = new Map<number, Set<string>>();
let failMembership = false;
let fake: Server;
let app: INestApplication;
let prisma: PrismaService;
// Har ishga tushirishda yangi update_id (oldingilari bazada "qayta ishlangan" bo'lib qoladi).
let updateId = Date.now() * 100;
const http = () => request(app.getHttpServer());

function startFake(): Promise<string> {
  fake = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const method = (req.url ?? "").split("/").pop()!;
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      calls.push({ method, body });
      res.setHeader("Content-Type", "application/json");
      if (method === "getChatMember") {
        if (failMembership) return res.writeHead(502).end(JSON.stringify({ ok: false, description: "Bad Gateway" }));
        const ok = members.get(Number(body.user_id))?.has(String(body.chat_id));
        return res.end(JSON.stringify({ ok: true, result: { status: ok ? "member" : "left" } }));
      }
      res.end(JSON.stringify({ ok: true, result: method === "sendMessage" ? { message_id: 1 } : true }));
    });
  });
  return new Promise((r) => fake.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(fake.address() as AddressInfo).port}`)));
}

function env(on: boolean, apiBase = "") {
  const vars: Record<string, string> = {
    TELEGRAM_BOT_TOKEN: "123456:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    TELEGRAM_WEBHOOK_SECRET: SECRET,
    TELEGRAM_CHANNEL_ID: CHANNEL,
    TELEGRAM_GROUP_ID: GROUP,
    TELEGRAM_CHANNEL_INVITE_URL: "https://t.me/+channel",
    TELEGRAM_GROUP_INVITE_URL: "https://t.me/+group",
    SITE_URL: "https://site.example",
    TELEGRAM_API_BASE: apiBase,
  };
  for (const [k, v] of Object.entries(vars)) on ? (process.env[k] = v) : delete process.env[k];
}

const hook = (update: Record<string, unknown>, secret = SECRET) => http().post("/telegram/webhook").set("X-Telegram-Bot-Api-Secret-Token", secret).send({ update_id: ++updateId, ...update });
const from = (id: number) => ({ id, is_bot: false, first_name: "X" });
const text = (uid: number, t: string, message_id = 1) => hook({ message: { message_id, from: from(uid), chat: { id: uid, type: "private" }, text: t } });
const tap = (uid: number, data: string) => hook({ callback_query: { id: `cb${updateId}`, from: from(uid), data, message: { message_id: 1, chat: { id: uid, type: "private" } } } });
const contact = (uid: number, phone: string, owner: number | null = uid) => hook({ message: { message_id: 2, from: from(uid), chat: { id: uid, type: "private" }, contact: { phone_number: phone, ...(owner !== null ? { user_id: owner } : {}) } } });
const sent = () => calls.filter((c) => c.method === "sendMessage").map((c) => c.body);
const lastText = () => String(sent().at(-1)?.text ?? "");
const lastLink = () => {
  const kb = (sent().at(-1)?.reply_markup as { inline_keyboard?: { url?: string }[][] })?.inline_keyboard;
  const url = kb?.flat().find((b) => b.url?.includes("/parol-ornatish#t="))?.url;
  return url ? url.split("#t=")[1] : null;
};
const join = (uid: number) => members.set(uid, new Set([CHANNEL, GROUP]));

/** /start → til → a'zolik → raqam (o'z kontakti). */
async function toPhoneStep(uid: number, start = "/start register") {
  join(uid);
  await text(uid, start).expect(200);
  await tap(uid, "lang:uz-latn").expect(200);
  expect(lastText()).toBe(T.askPhone);
}

async function cleanup() {
  await prisma.user.deleteMany({ where: { phone: { in: Object.values(PHONES) } } });
  await prisma.telegramChat.deleteMany({ where: { chatId: { gte: 9_000_000n, lt: 9_100_000n } } });
  await prisma.telegramLinkToken.deleteMany({ where: { chatId: { gte: 9_000_000n, lt: 9_100_000n } } });
}

beforeAll(async () => {
  const base = await startFake();
  env(true, base);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await cleanup();
  const hash = await hashSecret(PASSWORD);
  await prisma.user.create({ data: { phone: PHONES.taken, passwordHash: hash, firstName: "Band", lastName: "Raqam", registeredAt: new Date() } });
  await prisma.user.create({ data: { phone: PHONES.blocked, passwordHash: hash, firstName: "Blok", lastName: "Lan", registeredAt: new Date(), siteAccessBlocked: true } });
  await prisma.user.create({ data: { phone: PHONES.legacy, firstName: "Eski", lastName: "Foydalanuvchi", registeredAt: new Date() } });
  await prisma.user.create({ data: { phone: PHONES.referrer, passwordHash: hash, firstName: "Taklif", lastName: "Qiluvchi", registeredAt: new Date(), referralCode: "TGREF234" } });
});

beforeEach(() => {
  calls = [];
  failMembership = false;
});

afterAll(async () => {
  await cleanup();
  await app.close();
  env(false);
  await new Promise((r) => fake.close(r));
});

describe("sinov belgisi", () => {
  it("STAGING=true da har xabar \"SINOV\" bilan boshlanadi, haqiqiy muhitda belgi yo'q", async () => {
    const prev = process.env.STAGING;
    process.env.STAGING = "true";
    await text(9_000_900, "/start").expect(200);
    expect(lastText().startsWith("🧪 SINOV\n")).toBe(true);
    delete process.env.STAGING;
    await text(9_000_900, "/start").expect(200);
    expect(lastText()).toBe(T.chooseLang);
    if (prev !== undefined) process.env.STAGING = prev;
  });
});

describe("webhook himoyasi", () => {
  it("maxfiy sarlavhasiz/noto'g'ri — 401; sozlanmagan bot — 404 (sayt buzilmaydi); takror update bajarilmaydi", async () => {
    await http().post("/telegram/webhook").send({ update_id: 1 }).expect(401);
    await hook({}, "wrong-secret-wrong-secret").expect(401);

    const saved = process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    await hook({}).expect(404);
    await http().get("/leaderboard?top=10").expect(200);
    process.env.TELEGRAM_BOT_TOKEN = saved;

    const body = { update_id: ++updateId, message: { message_id: 1, from: from(9_000_001), chat: { id: 9_000_001, type: "private" }, text: "/start" } };
    await http().post("/telegram/webhook").set("X-Telegram-Bot-Api-Secret-Token", SECRET).send(body).expect(200);
    const again = await http().post("/telegram/webhook").set("X-Telegram-Bot-Api-Secret-Token", SECRET).send(body).expect(200);
    expect(again.body).toMatchObject({ duplicate: true });
    expect(sent()).toHaveLength(1);
    // Token javoblarda yo'q.
    expect(JSON.stringify(again.body)).not.toContain("AAAAAAAA");
  });
});

describe("ro'yxatdan o'tish", () => {
  it("a'zolik → kontakt (begona/qo'lda/+998 emas rad) → ism → familiya → holat → rozilik → havola; parol saqlangach kabinet va bot xabari; referal saqlanadi", async () => {
    const uid = 9_000_010;
    await text(uid, "/start register-tgref234").expect(200);
    expect(lastText()).toBe(T.chooseLang);
    await tap(uid, "lang:uz-latn").expect(200);
    expect(lastText()).toBe(T.joinBoth);
    members.set(uid, new Set([CHANNEL]));
    await tap(uid, "check").expect(200);
    expect(lastText()).toBe(T.notMemberYet);
    join(uid);
    await tap(uid, "check").expect(200);
    expect(lastText()).toBe(T.askPhone);

    await text(uid, "+998 78 304 00 01").expect(200);
    expect(lastText()).toBe(T.typedPhone);
    await contact(uid, "998783040001", 12345).expect(200);
    expect(lastText()).toBe(T.foreignContact);
    await contact(uid, "998783040001", null).expect(200);
    expect(lastText()).toBe(T.foreignContact);
    await contact(uid, "79001234567").expect(200);
    expect(lastText()).toBe(T.notUzPhone);
    await contact(uid, "998783040001").expect(200);
    expect(sent().at(-2)?.text).toBe(T.phoneConfirmed);
    expect(lastText()).toBe(T.askFirstName);

    // Parolga o'xshash matn — o'chiriladi va ogohlantiriladi, saqlanmaydi.
    await text(uid, "MaxfiyParol123", 55).expect(200);
    expect(calls.find((c) => c.method === "deleteMessage")?.body).toMatchObject({ message_id: 55 });
    expect(lastText()).toBe(T.passwordWarning);
    const chatRow = await prisma.telegramChat.findUniqueOrThrow({ where: { chatId: BigInt(uid) } });
    expect(JSON.stringify(chatRow.data)).not.toContain("MaxfiyParol123");

    await text(uid, "Bob0").expect(200);
    expect(lastText()).toBe(T.badName);
    await text(uid, "Aziza").expect(200);
    await text(uid, "Karimova").expect(200);
    expect(lastText()).toBe(T.askExamStatus);
    await tap(uid, "exam:failed-before").expect(200);
    expect(lastText()).toBe(T.askConsent);
    await tap(uid, "consent").expect(200);
    expect(lastText()).toBe(T.setPasswordRegister);
    const token = lastLink()!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Bazada token emas, faqat xesh.
    const link = await prisma.telegramLinkToken.findFirstOrThrow({ where: { chatId: BigInt(uid) }, orderBy: { createdAt: "desc" } });
    expect(link.tokenHash).not.toBe(token);
    expect(JSON.stringify({ ...link, chatId: String(link.chatId) })).not.toContain(token);
    expect(await prisma.user.findUnique({ where: { phone: PHONES.fresh } })).toBeNull();

    // Oldindan ko'rish (bir necha marta) — sarflamaydi.
    for (let i = 0; i < 3; i++) expect((await http().post("/auth/telegram-link/inspect").send({ token }).expect(200)).body).toMatchObject({ purpose: "register", firstName: "Aziza" });
    // Zaif parol — havola sarflanmaydi.
    await http().post("/auth/telegram-link/complete").send({ token, password: "zaif", passwordConfirm: "zaif" }).expect(400);
    await http().post("/auth/telegram-link/complete").send({ token, password: PASSWORD, passwordConfirm: "Boshqa-Parol8" }).expect(400);
    calls = [];
    const done = await http().post("/auth/telegram-link/complete").send({ token, password: PASSWORD, passwordConfirm: PASSWORD }).expect(200);
    const me = await http().get("/me").set("Authorization", `Bearer ${(done.body as { token: string }).token}`).expect(200);
    expect(me.body).toMatchObject({ registered: true, profile: { firstName: "Aziza", lastName: "Karimova", examStatus: "failed-before" } });
    expect(lastText()).toBe(T.registered);
    expect(JSON.stringify(sent().at(-1)?.reply_markup)).toContain("/kabinet");
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: PHONES.fresh } });
    expect(user.phoneVerifiedAt).not.toBeNull();
    expect(user.consentAt).not.toBeNull();
    const referrer = await prisma.user.findUniqueOrThrow({ where: { phone: PHONES.referrer } });
    expect(await prisma.referral.findUnique({ where: { referredUserId: user.id } })).toMatchObject({ referrerId: referrer.id });
    // Saytda telefon + parol bilan kirish ishlaydi.
    await http().post("/auth/login").send({ phone: PHONES.fresh, password: PASSWORD }).expect(200);

    // Qayta ishlatish — 410.
    await http().post("/auth/telegram-link/complete").send({ token, password: PASSWORD, passwordConfirm: PASSWORD }).expect(410);
    await http().post("/auth/telegram-link/inspect").send({ token }).expect(410);
  });

  it("band raqam — kirish va tiklash tugmalari; tiklash shu suhbatda raqamni qayta so'ramaydi", async () => {
    const uid = 9_000_020;
    await toPhoneStep(uid);
    await contact(uid, "998783040002").expect(200);
    expect(lastText()).toBe(T.phoneTaken);
    const kb = JSON.stringify(sent().at(-1)?.reply_markup);
    expect(kb).toContain("?kirish");
    expect(kb).toContain("flow:reset");
    await tap(uid, "flow:reset").expect(200);
    expect(lastText()).toBe(T.setPasswordReset);
    expect(lastLink()).toBeTruthy();
  });

  it("Telegram xatosi — 'Birozdan keyin', tekshiruv chetlab o'tilmaydi", async () => {
    const uid = 9_000_030;
    join(uid);
    await text(uid, "/start").expect(200);
    failMembership = true;
    await tap(uid, "lang:ru").expect(200);
    expect(lastText()).toBe(BOT_TEXTS.ru.tryLater);
    expect((await prisma.telegramChat.findUniqueOrThrow({ where: { chatId: BigInt(uid) } })).step).not.toBe("phone");
    // Kontakt yuborilsa ham qabul qilinmaydi (raqam qadamida emas).
    await contact(uid, "998783040006").expect(200);
    expect(lastText()).toBe(BOT_TEXTS.ru.unknown);
    failMembership = false;
    await tap(uid, "check").expect(200);
    expect(lastText()).toBe(BOT_TEXTS.ru.askPhone);
  });
});

describe("parolni tiklash", () => {
  it("mavjud raqam — havola; yangi parol eski seanslarni yopadi; muddati o'tgan havola — 410", async () => {
    const old = (await http().post("/auth/login").send({ phone: PHONES.taken, password: PASSWORD }).expect(200)).body as { token: string };
    const uid = 9_000_040;
    await toPhoneStep(uid, "/start reset");
    await contact(uid, "+998783040002").expect(200);
    const token = lastLink()!;
    expect(lastText()).toBe(T.setPasswordReset);
    expect((await http().post("/auth/telegram-link/inspect").send({ token }).expect(200)).body).toMatchObject({ purpose: "reset", firstName: "Band" });

    // Yangi havola so'ralsa, eskisi bekor bo'ladi; muddati o'tgani ham ishlamaydi.
    await tap(uid, "flow:reset").expect(200);
    const token2 = lastLink()!;
    await http().post("/auth/telegram-link/complete").send({ token, password: "Yangi-Parol9", passwordConfirm: "Yangi-Parol9" }).expect(410);
    await prisma.telegramLinkToken.updateMany({ where: { chatId: BigInt(uid), usedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await http().post("/auth/telegram-link/complete").send({ token: token2, password: "Yangi-Parol9", passwordConfirm: "Yangi-Parol9" }).expect(410);

    await tap(uid, "flow:reset").expect(200);
    const token3 = lastLink()!;
    const done = (await http().post("/auth/telegram-link/complete").send({ token: token3, password: "Yangi-Parol9", passwordConfirm: "Yangi-Parol9" }).expect(200)).body as { token: string };
    await http().get("/me").set("Authorization", `Bearer ${old.token}`).expect(401);
    await http().get("/me").set("Authorization", `Bearer ${done.token}`).expect(200);
    await http().post("/auth/login").send({ phone: PHONES.taken, password: PASSWORD }).expect(401);
    expect(lastText()).toBe(T.passwordChanged);
  });

  it("parolsiz eski foydalanuvchi parol oladi; ro'yxatda yo'q raqam — ro'yxatdan o'tish taklifi; bloklangan — havola yo'q", async () => {
    const uid = 9_000_050;
    await toPhoneStep(uid, "/start reset");
    await contact(uid, "998783040004").expect(200);
    const token = lastLink()!;
    await http().post("/auth/telegram-link/complete").send({ token, password: PASSWORD, passwordConfirm: PASSWORD }).expect(200);
    await http().post("/auth/login").send({ phone: PHONES.legacy, password: PASSWORD }).expect(200);

    const u2 = 9_000_051;
    await toPhoneStep(u2, "/start reset");
    await contact(u2, "998783040006").expect(200);
    expect(lastText()).toBe(T.notRegistered);
    expect(JSON.stringify(sent().at(-1)?.reply_markup)).toContain("flow:register");

    const u3 = 9_000_052;
    await toPhoneStep(u3, "/start reset");
    await contact(u3, "998783040003").expect(200);
    expect(lastText()).toBe(T.accountLocked);
    expect(lastLink()).toBeNull();
    expect(await prisma.telegramLinkToken.count({ where: { chatId: BigInt(u3) } })).toBe(0);
  });
});

describe("so'rov cheklovi", () => {
  it(`daqiqasiga ${BOT_RATE_PER_MINUTE} tadan ortig'i — bir marta ogohlantirish, keyin jim`, async () => {
    const uid = 9_000_060;
    for (let i = 0; i < BOT_RATE_PER_MINUTE + 5; i++) await text(uid, "salom").expect(200);
    const texts = sent().map((b) => b.text);
    expect(texts.filter((t) => t === T.slowDown)).toHaveLength(1);
    expect(texts).toHaveLength(BOT_RATE_PER_MINUTE + 1);
  });
});

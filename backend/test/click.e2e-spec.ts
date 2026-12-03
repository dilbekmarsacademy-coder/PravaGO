import "reflect-metadata";
import { createHash, randomUUID } from "crypto";
import { INestApplication, Logger, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService } from "../src/auth/auth.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { tiyinToSom } from "../src/payments/click/click.config";
import { somToTiyin } from "../src/payments/click/click.service";

// Click Shop API (Prepare/Complete) va Click orqali buyurtma.
const SECRET = "e2e-click-secret";
const SERVICE = "11111";
const STANDARD = 4_800_000; // STANDART_14, tiyin
const ENV = {
  PAYMENTS_ENABLED: "true",
  CLICK_SERVICE_ID: SERVICE,
  CLICK_MERCHANT_ID: "22222",
  CLICK_MERCHANT_USER_ID: "33333",
  CLICK_SECRET_KEY: SECRET,
  // Payme ham yoqilgan — provayderlar aralashmasligini tekshirish uchun.
  PAYME_ENV: "test",
  PAYME_MERCHANT_ID: "e2e-merchant",
  PAYME_KEY: "e2e-payme-prod-key",
  PAYME_TEST_KEY: "e2e-payme-test-key",
  PAYME_TEST_USERS: "",
  VERCEL_ENV: "",
  PAYMENT_ENFORCED: "true",
};

let app: INestApplication;
let prisma: PrismaService;
const userIds: string[] = [];
const http = () => request(app.getHttpServer());
let seq = Date.now() * 10;
const nextClickId = () => String(++seq);
/** 19 xonali click_trans_id (Number.MAX_SAFE_INTEGER'dan katta). */
const bigClickId = () => `9${String(Date.now()).slice(-9)}${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

async function newUser(data: Record<string, unknown> = {}) {
  const { token } = await app.get(AuthService).createAnonymousSession("e2e");
  const auth = { Authorization: `Bearer ${token}` };
  const { user } = (await app.get(AuthService).resolveToken(token)) as { user: { id: string } };
  userIds.push(user.id);
  await prisma.user.update({ where: { id: user.id }, data: { registeredAt: new Date(), firstName: "Click", ...data } });
  return { id: user.id, auth };
}
type U = Awaited<ReturnType<typeof newUser>>;

async function newOrder(user: U, tariff = "STANDART_14", provider = "click") {
  return (await http().post("/payments/create-order").set(user.auth).send({ tariff, provider }).expect(201)).body as { id: string; checkoutUrl: string };
}

const md5 = (s: string) => createHash("md5").update(s).digest("hex");
type Req = Record<string, string>;

function prepareReq(orderId: string, o: Partial<Req> = {}): Req {
  const r: Req = { click_trans_id: nextClickId(), service_id: SERVICE, click_paydoc_id: "777", merchant_trans_id: orderId, amount: "48000", action: "0", error: "0", error_note: "Success", sign_time: "2026-11-27 12:00:00", ...o };
  r.sign_string = o.sign_string ?? md5(r.click_trans_id + r.service_id + SECRET + r.merchant_trans_id + r.amount + r.action + r.sign_time);
  return r;
}
function completeReq(prep: Req, prepareId: number, o: Partial<Req> = {}): Req {
  const r: Req = { ...prep, action: "1", merchant_prepare_id: String(prepareId), error: "0", error_note: "Success", ...o };
  delete r.sign_string;
  r.sign_string = o.sign_string ?? md5(r.click_trans_id + r.service_id + SECRET + r.merchant_trans_id + r.merchant_prepare_id + r.amount + r.action + r.sign_time);
  return r;
}
/** Click forma ko'rinishida yuboradi. */
async function post(path: "prepare" | "complete", body: Req, json = false) {
  const r = http().post(`/payments/click/${path}`);
  return (await (json ? r.send(body) : r.type("form").send(body)).expect(200)).body;
}
async function prepared(orderId: string, o: Partial<Req> = {}) {
  const req = prepareReq(orderId, o);
  const res = await post("prepare", req);
  expect(res.error, JSON.stringify(res)).toBe(0);
  return { req, prepareId: res.merchant_prepare_id as number };
}
const order = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });
const subs = (orderId: string) => prisma.subscription.count({ where: { orderId } });

beforeAll(async () => {
  Object.assign(process.env, ENV);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
});
beforeEach(() => void Object.assign(process.env, ENV));
afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  for (const k of Object.keys(ENV)) delete process.env[k];
  process.env.PAYMENT_ENFORCED = "false";
  await app.close();
});

describe("summa o'girish", () => {
  it("so'm satri → tiyin (float'siz)", () => {
    expect(somToTiyin("48000")).toBe(4_800_000);
    expect(somToTiyin("48000.00")).toBe(4_800_000);
    expect(somToTiyin("48000.5")).toBe(4_800_050);
    expect(somToTiyin("0.29")).toBe(29);
    expect(somToTiyin("48000.001")).toBeNull();
    expect(somToTiyin("48000.000")).toBe(4_800_000);
    expect(somToTiyin("-1")).toBeNull();
    expect(somToTiyin("1e5")).toBeNull();
  });

  it("tiyin → Click summasi doim 'N.NN' (float'siz)", () => {
    expect(tiyinToSom(4_800_000)).toBe("48000.00");
    expect(tiyinToSom(4_800_050)).toBe("48000.50");
    expect(tiyinToSom(4_800_001)).toBe("48000.01");
    expect(tiyinToSom(29)).toBe("0.29");
    expect(tiyinToSom(0)).toBe("0.00");
    expect(tiyinToSom(123_456_789_012)).toBe("1234567890.12");
    expect(() => tiyinToSom(1.5)).toThrow();
    expect(() => tiyinToSom(-100)).toThrow();
  });
});

describe("create-order provider=click", () => {
  it("Click to'lov havolasini qaytaradi; summa so'mda, ikki kasr bilan", async () => {
    const u = await newUser();
    const o = await newOrder(u);
    expect(o.checkoutUrl.startsWith("https://my.click.uz/services/pay/?")).toBe(true);
    const url = new URL(o.checkoutUrl);
    expect(url.origin + url.pathname).toBe("https://my.click.uz/services/pay/");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      service_id: SERVICE,
      merchant_id: "22222",
      merchant_user_id: "33333",
      transaction_param: o.id,
      amount: "48000.00",
      return_url: `https://www.pravaishonch.uz/kabinet/tolov-natija?order=${o.id}`,
    });
    expect((await order(o.id)).provider).toBe("CLICK");
    // Payme buyurtmasi qayta ishlatilmaydi va aksincha.
    const p = await newOrder(u, "STANDART_14", "payme");
    expect(p.id).not.toBe(o.id);
    expect((await newOrder(u)).id).toBe(o.id);
  });

  it("tariffs: providers; Click env yo'q yoki PAYMENTS_ENABLED o'chiq — click o'chiq, create 503", async () => {
    const u = await newUser();
    expect((await http().get("/payments/tariffs").set(u.auth).expect(200)).body.providers).toEqual({ payme: true, click: true });
    delete process.env.CLICK_SECRET_KEY;
    expect((await http().get("/payments/tariffs").expect(200)).body.providers.click).toBe(false);
    expect((await http().post("/payments/create-order").set(u.auth).send({ tariff: "STANDART_14", provider: "click" }).expect(503)).body.code).toBe("PAYMENTS_DISABLED");
    process.env.CLICK_SECRET_KEY = SECRET;
    process.env.CLICK_SERVICE_ID = "abc";
    expect((await http().get("/payments/tariffs").expect(200)).body.providers.click).toBe(false);
    process.env.CLICK_SERVICE_ID = SERVICE;
    process.env.PAYMENTS_ENABLED = "false";
    expect((await http().post("/payments/create-order").set(u.auth).send({ tariff: "STANDART_14", provider: "click" }).expect(503)).body.code).toBe("PAYMENTS_DISABLED");
    await http().post("/payments/create-order").set(u.auth).send({ tariff: "STANDART_14", provider: "uzum" }).expect(400);
  });

  it("muddatsiz kirishi borga Click ham sotmaydi (409)", async () => {
    const u = await newUser({ paymentStatus: "PAID" });
    expect((await http().post("/payments/create-order").set(u.auth).send({ tariff: "PREMIUM", provider: "click" }).expect(409)).body.code).toBe("ALREADY_PAID");
  });
});

describe("Prepare", () => {
  it("to'g'ri so'rov: tranzaksiya yaratiladi, merchant_prepare_id butun son", async () => {
    const o = await newOrder(await newUser());
    const req = prepareReq(o.id);
    const res = await post("prepare", req);
    expect(res).toEqual({ click_trans_id: req.click_trans_id, merchant_trans_id: o.id, merchant_prepare_id: expect.any(Number), error: 0, error_note: "Success" });
    const t = await prisma.clickTransaction.findUniqueOrThrow({ where: { clickTransId: req.click_trans_id } });
    expect(t).toMatchObject({ orderId: o.id, clickPaydocId: "777", amount: STANDARD, state: 1, prepareId: res.merchant_prepare_id });
  });

  it("19 xonali click_trans_id va click_paydoc_id aniqligini yo'qotmaydi (Prepare va Complete)", async () => {
    const o = await newOrder(await newUser());
    const id = bigClickId();
    const paydoc = bigClickId();
    expect(id).toHaveLength(19);
    expect(Number.isSafeInteger(Number(id))).toBe(false);
    const req = prepareReq(o.id, { click_trans_id: id, click_paydoc_id: paydoc });
    const raw = await http().post("/payments/click/prepare").type("form").send(req).expect(200);
    expect(raw.text).toContain(`"click_trans_id":"${id}"`);
    expect(raw.body).toMatchObject({ click_trans_id: id, error: 0 });
    const t = await prisma.clickTransaction.findUniqueOrThrow({ where: { clickTransId: id } });
    expect(t.clickPaydocId).toBe(paydoc);
    const done = await http().post("/payments/click/complete").type("form").send(completeReq(req, raw.body.merchant_prepare_id)).expect(200);
    expect(done.text).toContain(`"click_trans_id":"${id}"`);
    expect(done.body).toMatchObject({ click_trans_id: id, merchant_confirm_id: raw.body.merchant_prepare_id, error: 0 });
    // JSON'da katta son allaqachon aniqligini yo'qotgan — qabul qilinmaydi (-8), yozuv yaratilmaydi.
    const lossy = prepareReq(o.id);
    const bad = await http().post("/payments/click/prepare").set("Content-Type", "application/json").send(JSON.stringify({ ...lossy }).replace(`"click_trans_id":"${lossy.click_trans_id}"`, `"click_trans_id":${id}1`)).expect(200);
    expect(bad.body.error).toBe(-8);
    // Raqam bo'lmagan click_paydoc_id -8.
    expect((await post("prepare", prepareReq(o.id, { click_paydoc_id: "12a" }))).error).toBe(-8);
  });

  it("JSON tanasi ham qabul qilinadi; '48000.00' summa ham to'g'ri", async () => {
    const o = await newOrder(await newUser());
    expect((await post("prepare", prepareReq(o.id, { amount: "48000.00" }), true)).error).toBe(0);
  });

  it("sign noto'g'ri -1; boshqa kalit, o'zgartirilgan summa yoki vaqt bilan ham -1", async () => {
    const o = await newOrder(await newUser());
    for (const bad of [
      prepareReq(o.id, { sign_string: "0".repeat(32) }),
      prepareReq(o.id, { sign_string: md5("x") }),
      { ...prepareReq(o.id), amount: "48000.00" }, // sign "48000" bilan hisoblangan
      { ...prepareReq(o.id), sign_time: "2026-11-27 12:00:01" },
    ]) {
      expect((await post("prepare", bad)).error).toBe(-1);
    }
    const r = prepareReq(o.id);
    expect((await post("prepare", { ...r, sign_string: r.sign_string.toUpperCase() })).error).toBe(0);
    expect(await prisma.clickTransaction.count({ where: { orderId: o.id } })).toBe(1);
  });

  it("noto'g'ri summa -2; buyurtma yo'q -5; action noto'g'ri -3; maydon yetishmaydi -8; boshqa service_id -8", async () => {
    const o = await newOrder(await newUser());
    expect((await post("prepare", prepareReq(o.id, { amount: "25000" }))).error).toBe(-2);
    expect((await post("prepare", prepareReq(o.id, { amount: "48000.01" }))).error).toBe(-2);
    expect((await post("prepare", prepareReq(randomUUID()))).error).toBe(-5);
    expect((await post("prepare", prepareReq("not-an-order"))).error).toBe(-5);
    expect((await post("prepare", prepareReq(o.id, { action: "1" }))).error).toBe(-3);
    const { sign_time: _omit, ...noTime } = prepareReq(o.id);
    expect((await post("prepare", noTime as Req)).error).toBe(-8);
    expect((await post("prepare", prepareReq(o.id, { service_id: "99999" }))).error).toBe(-8);
    const empty = (await http().post("/payments/click/prepare").type("form").send("").expect(200)).body;
    expect(empty).toMatchObject({ error: -8, merchant_prepare_id: null });
    expect(await prisma.clickTransaction.count({ where: { orderId: o.id } })).toBe(0);
  });

  it("takroriy Prepare (bir xil click_trans_id) — o'sha javob, yangi yozuv yo'q; parallel ham", async () => {
    const o = await newOrder(await newUser());
    const req = prepareReq(o.id);
    const results = await Promise.all([post("prepare", req), post("prepare", req), post("prepare", req)]);
    expect(new Set(results.map((r) => JSON.stringify(r))).size).toBe(1);
    expect(results[0].error).toBe(0);
    expect(await prisma.clickTransaction.count({ where: { orderId: o.id } })).toBe(1);
  });

  it("boshqa provayder: Payme buyurtmasi Click'da -5; Payme tranzaksiyasi bor buyurtma -4", async () => {
    const u = await newUser();
    const payme = await newOrder(u, "STANDART_14", "payme");
    expect((await post("prepare", prepareReq(payme.id))).error).toBe(-5);
    const click = await newOrder(u);
    await prisma.paymeTransaction.create({ data: { paymeId: randomUUID(), orderId: click.id, amount: STANDARD, state: 1, paymeTime: BigInt(Date.now()), createTime: BigInt(Date.now()) } });
    expect((await post("prepare", prepareReq(click.id))).error).toBe(-4);
  });
});

describe("Complete", () => {
  it("muvaffaqiyat: Order=PAID, obuna faollashadi, merchant_confirm_id qaytadi", async () => {
    const u = await newUser();
    const o = await newOrder(u);
    const { req, prepareId } = await prepared(o.id);
    const res = await post("complete", completeReq(req, prepareId));
    expect(res).toEqual({ click_trans_id: req.click_trans_id, merchant_trans_id: o.id, merchant_confirm_id: prepareId, error: 0, error_note: "Success" });
    expect((await order(o.id)).status).toBe("PAID");
    expect(await subs(o.id)).toBe(1);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(user.subscriptionTariff).toBe("STANDART_14");
    expect(user.subscriptionUntil!.getTime()).toBeGreaterThan(Date.now() + 13 * 86_400_000);
    expect((await http().get(`/payments/order/${o.id}`).set(u.auth).expect(200)).body.status).toBe("PAID");
    // To'langan buyurtmaga yangi Prepare -4.
    expect((await post("prepare", prepareReq(o.id))).error).toBe(-4);
  });

  it("takroriy va parallel Complete: bir xil javob, obuna bitta", async () => {
    const u = await newUser();
    const o = await newOrder(u);
    const { req, prepareId } = await prepared(o.id);
    const c = completeReq(req, prepareId);
    const results = await Promise.all([post("complete", c), post("complete", c), post("complete", c)]);
    for (const r of results) expect(r).toMatchObject({ error: 0, merchant_confirm_id: prepareId });
    const until = (await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).subscriptionUntil;
    expect((await post("complete", c)).merchant_confirm_id).toBe(prepareId);
    expect(await subs(o.id)).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).subscriptionUntil).toEqual(until);
  });

  it("Click xatosi bilan Complete (error<0): -9, tranzaksiya bekor, obuna yo'q; keyin yangi to'lov mumkin", async () => {
    const o = await newOrder(await newUser());
    const { req, prepareId } = await prepared(o.id);
    const res = await post("complete", completeReq(req, prepareId, { error: "-5017", error_note: "Insufficient funds" }));
    expect(res).toMatchObject({ error: -9, merchant_confirm_id: null });
    expect((await prisma.clickTransaction.findUniqueOrThrow({ where: { clickTransId: req.click_trans_id } })).state).toBe(-1);
    expect((await order(o.id)).status).toBe("PENDING");
    expect(await subs(o.id)).toBe(0);
    // Bekor qilingan tranzaksiyaga muvaffaqiyatli Complete ham -9; takroriy Prepare -9.
    expect((await post("complete", completeReq(req, prepareId))).error).toBe(-9);
    expect((await post("prepare", req)).error).toBe(-9);
    const again = await prepared(o.id);
    expect((await post("complete", completeReq(again.req, again.prepareId))).error).toBe(0);
    expect(await subs(o.id)).toBe(1);
  });

  it("noto'g'ri sign -1; noto'g'ri merchant_prepare_id / click_trans_id -6; noto'g'ri summa -2", async () => {
    const o = await newOrder(await newUser());
    const { req, prepareId } = await prepared(o.id);
    expect((await post("complete", completeReq(req, prepareId, { sign_string: md5("x") }))).error).toBe(-1);
    // Complete sign'i merchant_prepare_id'siz (Prepare formulasi) — -1.
    expect((await post("complete", { ...completeReq(req, prepareId), sign_string: md5(req.click_trans_id + SERVICE + SECRET + o.id + req.amount + "1" + req.sign_time) })).error).toBe(-1);
    expect((await post("complete", completeReq(req, prepareId + 100000))).error).toBe(-6);
    expect((await post("complete", completeReq({ ...req, click_trans_id: nextClickId() }, prepareId))).error).toBe(-6);
    expect((await post("complete", completeReq(req, prepareId, { amount: "47999" }))).error).toBe(-2);
    expect((await post("complete", completeReq(req, prepareId, { action: "0" }))).error).toBe(-3);
    expect((await order(o.id)).status).toBe("PENDING");
    expect((await post("complete", completeReq(req, prepareId))).error).toBe(0);
  });

  it("ikki Prepare bitta buyurtmada: biri to'lansa ikkinchisi -4 va bekor, obuna bitta", async () => {
    const o = await newOrder(await newUser());
    const a = await prepared(o.id);
    const b = await prepared(o.id);
    expect((await post("complete", completeReq(a.req, a.prepareId))).error).toBe(0);
    expect((await post("complete", completeReq(b.req, b.prepareId))).error).toBe(-4);
    expect((await prisma.clickTransaction.findUniqueOrThrow({ where: { clickTransId: b.req.click_trans_id } })).state).toBe(-1);
    expect(await subs(o.id)).toBe(1);
  });

  it("obunani faollashtirishda kutilmagan xato: -7, hech narsa saqlanmaydi, qayta Complete obunani beradi", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(Logger.prototype, "error").mockImplementation((msg: unknown) => void lines.push(String(msg)));
    try {
      const u = await newUser();
      const o = await newOrder(u);
      const { req, prepareId } = await prepared(o.id);
      // Subscription.orderId unique — oldindan qo'yilgan yozuv markOrderPaid ichida xato beradi.
      const blocker = await prisma.subscription.create({ data: { userId: u.id, orderId: o.id, tariff: "STANDART_14", durationDays: 14, activatedAt: new Date(), startsAt: new Date() } });
      const c = completeReq(req, prepareId);
      const res = await post("complete", c);
      expect(res).toEqual({ click_trans_id: req.click_trans_id, merchant_trans_id: o.id, merchant_confirm_id: null, error: -7, error_note: "Failed to update user" });
      expect((await prisma.clickTransaction.findUniqueOrThrow({ where: { clickTransId: req.click_trans_id } })).state).toBe(1);
      expect((await order(o.id)).status).toBe("PENDING");
      const err = lines.find((l) => l.startsWith("complete failed"));
      expect(err).toContain(`orderId=${o.id}`);
      expect(err).toContain(`click_trans_id=${req.click_trans_id}`);
      expect(lines.join("\n")).not.toContain(c.sign_string);
      expect(lines.join("\n")).not.toContain(SECRET);
      // Muammo bartaraf etildi — Click qayta urinadi.
      await prisma.subscription.delete({ where: { id: blocker.id } });
      expect(await post("complete", c)).toMatchObject({ error: 0, merchant_confirm_id: prepareId });
      expect((await order(o.id)).status).toBe("PAID");
      expect(await subs(o.id)).toBe(1);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).subscriptionTariff).toBe("STANDART_14");
    } finally {
      spy.mockRestore();
    }
  });

  it("boshqa provayderda to'langan buyurtma: Complete -4, obuna qo'shilmaydi", async () => {
    const u = await newUser();
    const o = await newOrder(u);
    const { req, prepareId } = await prepared(o.id);
    // Buyurtma Click Complete'dan oldin boshqa yo'l bilan to'langan deb belgilanadi.
    await prisma.order.update({ where: { id: o.id }, data: { status: "PAID", paidAt: new Date() } });
    expect((await post("complete", completeReq(req, prepareId))).error).toBe(-4);
    expect(await subs(o.id)).toBe(0);
  });
});

describe("env yo'q va loglar", () => {
  it("Click env yo'q: prepare/complete -8, hech narsa yozilmaydi", async () => {
    const o = await newOrder(await newUser());
    const req = prepareReq(o.id);
    for (const k of ["CLICK_SECRET_KEY", "CLICK_SERVICE_ID", "CLICK_MERCHANT_ID", "CLICK_MERCHANT_USER_ID"] as const) {
      process.env[k] = "";
      expect((await post("prepare", req)).error, k).toBe(-8);
      expect((await post("complete", completeReq(req, 1))).error, k).toBe(-8);
      process.env[k] = ENV[k];
    }
    expect(await prisma.clickTransaction.count({ where: { orderId: o.id } })).toBe(0);
  });

  it("logda kalit va to'liq sign_string yo'q", async () => {
    const lines: string[] = [];
    const spies = (["log", "warn", "error"] as const).map((m) => vi.spyOn(Logger.prototype, m).mockImplementation((msg: unknown) => void lines.push(String(msg))));
    try {
      const o = await newOrder(await newUser());
      const { req, prepareId } = await prepared(o.id);
      await post("complete", completeReq(req, prepareId));
      await post("prepare", prepareReq(o.id, { sign_string: md5("bad") }));
      const all = lines.join("\n");
      expect(all).toContain("complete {");
      expect(all).not.toContain(SECRET);
      expect(all).not.toContain(req.sign_string);
      expect(all).not.toContain(md5("bad"));
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });
});

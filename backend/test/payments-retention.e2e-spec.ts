import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { PaymentProvider, OrderStatus, Tariff } from "@prisma/client";
import { createHash } from "crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { buildOnlineRevenue, tiyinToSomNumber, type OnlineRevenue, type RevenueRow } from "../src/admin/stats/online-revenue";
import { PrismaService } from "../src/prisma/prisma.service";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";

// Admin statistikadagi Payme/Click daromadi va foydalanuvchi o'chirilganda to'lov yozuvlari saqlanishi.

const ADMIN = "e2e-pay-retention";
const PASSWORD = "Retention-Admin-12345";
const SECRET = "e2e-retention-click-secret";
const SERVICE = "44444";
const ENV = {
  CLICK_SERVICE_ID: SERVICE,
  CLICK_MERCHANT_ID: "55555",
  CLICK_MERCHANT_USER_ID: "66666",
  CLICK_SECRET_KEY: SECRET,
  PAYME_TEST_USERS: "",
};
const DAY = 24 * 60 * 60 * 1000;

let app: INestApplication;
let prisma: PrismaService;
let admin: Record<string, string>;
const userIds: string[] = [];
const orderIds: string[] = [];
let seq = Date.now() * 10;
const http = () => request(app.getHttpServer());
const uniq = () => String(++seq);

async function newUser(data: { firstName?: string; lastName?: string; type?: "SELF" | "CENTER"; login?: string } = {}) {
  const u = await prisma.user.create({ data: { phone: `+99890${uniq().slice(-7)}`, registeredAt: new Date(), firstName: "Retention", lastName: "Test", ...data } });
  userIds.push(u.id);
  return u;
}

async function newOrder(userId: string, provider: PaymentProvider, tariff: Tariff, amount: number, status: OrderStatus = "PAID", paidAt: Date | null = new Date()) {
  const o = await prisma.order.create({ data: { userId, provider, tariff, amount, status, paidAt: status === "PAID" ? paidAt : null, durationDays: tariff.startsWith("STANDART") ? 7 : null } });
  orderIds.push(o.id);
  return o;
}

async function revenue(): Promise<OnlineRevenue> {
  const res = await http().get("/admin/stats/dashboard?range=7d").set(admin).expect(200);
  return res.body.onlineRevenue as OnlineRevenue;
}

const prov = (r: OnlineRevenue, p: PaymentProvider) => r.providers.find((x) => x.provider === p)!;
const tariffOf = (r: OnlineRevenue, p: PaymentProvider, t: Tariff) => prov(r, p).byTariff.find((x) => x.tariff === t)!;

beforeAll(async () => {
  Object.assign(process.env, ENV);
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await createTestAdmin(prisma, ADMIN, PASSWORD);
  admin = await adminHeaders(app, ADMIN, PASSWORD, "10.60.0.1");
});
beforeEach(() => void Object.assign(process.env, ENV));
afterAll(async () => {
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  for (const k of Object.keys(ENV)) delete process.env[k];
  await app.close();
});

describe("onlayn daromad hisobi (sof funksiya)", () => {
  const row = (o: Partial<RevenueRow>): RevenueRow => ({
    provider: "PAYME", tariff: "STANDART_7", test: false,
    count: 0, amount: 0, countToday: 0, amountToday: 0, count7d: 0, amount7d: 0, count30d: 0, amount30d: 0, ...o,
  });

  it("tiyin → so'm, provayder va tarif bo'yicha; sinov to'lovlari alohida", () => {
    const r = buildOnlineRevenue(
      [
        row({ provider: "PAYME", tariff: "STANDART_7", count: 2, amount: 5_000_000, countToday: 1, amountToday: 2_500_000, count7d: 2, amount7d: 5_000_000, count30d: 2, amount30d: 5_000_000 }),
        row({ provider: "CLICK", tariff: "PREMIUM", count: 1, amount: 30_000_000, count30d: 1, amount30d: 30_000_000 }),
        row({ provider: "CLICK", tariff: "STANDART_7", test: true, count: 1, amount: 100_000, countToday: 1, amountToday: 100_000 }),
      ],
      1,
    );
    expect(r.total).toEqual({ count: 3, revenue: 350_000 });
    expect(r.today).toEqual({ count: 1, revenue: 25_000 });
    expect(r.d30).toEqual({ count: 3, revenue: 350_000 });
    expect(prov(r, "PAYME").total).toEqual({ count: 2, revenue: 50_000 });
    expect(prov(r, "CLICK").total).toEqual({ count: 1, revenue: 300_000 });
    expect(prov(r, "CLICK").today).toEqual({ count: 0, revenue: 0 });
    expect(tariffOf(r, "CLICK", "PREMIUM")).toMatchObject({ count: 1, revenue: 300_000, label: "Premium" });
    expect(tariffOf(r, "CLICK", "STANDART_7")).toMatchObject({ count: 0, revenue: 0 });
    expect(prov(r, "PAYME").byTariff).toHaveLength(5);
    expect(r.excludedTest).toEqual({ count: 1, revenue: 1_000 });
    expect(r.testUsers).toBe(1);
    expect(tiyinToSomNumber(4_800_050)).toBe(48_000.5);
  });

  it("bo'sh ma'lumot — nollar", () => {
    const r = buildOnlineRevenue([], 0);
    expect(r.total).toEqual({ count: 0, revenue: 0 });
    expect(r.providers.map((p) => p.provider)).toEqual(["PAYME", "CLICK"]);
  });
});

describe("admin dashboard: onlineRevenue", () => {
  it("faqat PAID buyurtmalar, paidAt bo'yicha davrlar; PAYME_TEST_USERS hisobga olinmaydi", async () => {
    const buyer = await newUser();
    const tester = await newUser({ firstName: "Payme", lastName: "Sandbox" });
    process.env.PAYME_TEST_USERS = `other-id, ${tester.id}`;
    const before = await revenue();

    await newOrder(buyer.id, "PAYME", "STANDART_7", 2_500_000);
    await newOrder(buyer.id, "CLICK", "PREMIUM", 30_000_000, "PAID", new Date(Date.now() - 10 * DAY));
    await newOrder(buyer.id, "CLICK", "STANDART_14", 4_800_000, "PAID", new Date(Date.now() - 40 * DAY));
    await newOrder(buyer.id, "PAYME", "MENTOR", 50_000_000, "PENDING");
    await newOrder(buyer.id, "CLICK", "STANDART_30", 7_500_000, "CANCELLED");
    await newOrder(tester.id, "CLICK", "STANDART_7", 100_000);

    const after = await revenue();
    const d = (a: { count: number; revenue: number }, b: { count: number; revenue: number }) => ({ count: a.count - b.count, revenue: a.revenue - b.revenue });

    expect(after.testUsers).toBe(2);
    expect(d(prov(after, "PAYME").total, prov(before, "PAYME").total)).toEqual({ count: 1, revenue: 25_000 });
    expect(d(prov(after, "PAYME").today, prov(before, "PAYME").today)).toEqual({ count: 1, revenue: 25_000 });
    expect(d(prov(after, "CLICK").total, prov(before, "CLICK").total)).toEqual({ count: 2, revenue: 348_000 });
    expect(d(prov(after, "CLICK").today, prov(before, "CLICK").today)).toEqual({ count: 0, revenue: 0 });
    expect(d(prov(after, "CLICK").d7, prov(before, "CLICK").d7)).toEqual({ count: 0, revenue: 0 });
    expect(d(prov(after, "CLICK").d30, prov(before, "CLICK").d30)).toEqual({ count: 1, revenue: 300_000 });
    expect(d(after.total, before.total)).toEqual({ count: 3, revenue: 373_000 });
    expect(tariffOf(after, "CLICK", "PREMIUM").count - tariffOf(before, "CLICK", "PREMIUM").count).toBe(1);
    expect(tariffOf(after, "PAYME", "MENTOR").count - tariffOf(before, "PAYME", "MENTOR").count).toBe(0);
    expect(d(after.excludedTest, before.excludedTest)).toEqual({ count: 1, revenue: 1_000 });

    // Sinov ro'yxati bo'sh bo'lsa — o'sha to'lov daromadga qo'shiladi.
    process.env.PAYME_TEST_USERS = "";
    const noTest = await revenue();
    expect(noTest.testUsers).toBe(0);
    expect(d(prov(noTest, "CLICK").today, prov(after, "CLICK").today)).toEqual({ count: 1, revenue: 1_000 });
  });

  it("admin bo'lmasa yopiq", async () => {
    await http().get("/admin/stats/dashboard?range=7d").expect(403);
  });
});

describe("foydalanuvchi o'chirilganda to'lov yozuvlari saqlanadi", () => {
  it("admin foydalanuvchini o'chiradi: buyurtmalar, Payme/Click tranzaksiyalari qoladi; ochiq buyurtma bekor; daromad o'zgarmaydi", async () => {
    const u = await newUser({ firstName: "Aziz", lastName: "Karimov" });
    const paidClick = await newOrder(u.id, "CLICK", "STANDART_7", 2_500_000);
    const click = await prisma.clickTransaction.create({ data: { clickTransId: uniq(), clickPaydocId: uniq(), orderId: paidClick.id, amount: 2_500_000, state: 2, confirmId: 0 } });
    await prisma.subscription.create({ data: { userId: u.id, orderId: paidClick.id, tariff: "STANDART_7", durationDays: 7, activatedAt: new Date(), startsAt: new Date() } });
    const paidPayme = await newOrder(u.id, "PAYME", "PREMIUM", 30_000_000);
    const now = BigInt(Date.now());
    const payme = await prisma.paymeTransaction.create({ data: { paymeId: `e2e-${uniq()}`, orderId: paidPayme.id, amount: 30_000_000, state: 2, paymeTime: now, createTime: now, performTime: now } });
    const pending = await newOrder(u.id, "CLICK", "STANDART_14", 4_800_000, "PENDING");

    const before = await revenue();
    await http().delete(`/admin/users/${u.id}`).set(admin).expect(204);

    expect(await prisma.user.findUnique({ where: { id: u.id } })).toBeNull();
    const orders = await prisma.order.findMany({ where: { id: { in: [paidClick.id, paidPayme.id, pending.id] } } });
    expect(orders).toHaveLength(3);
    for (const o of orders) {
      expect(o.userId).toBeNull();
      expect(o.formerUserId).toBe(u.id);
      expect(o.customerName).toBe("Aziz Karimov");
      expect(o.customerPhone).toBe(u.phone);
    }
    expect(orders.find((o) => o.id === paidClick.id)).toMatchObject({ status: "PAID", amount: 2_500_000 });
    expect(orders.find((o) => o.id === paidPayme.id)).toMatchObject({ status: "PAID", amount: 30_000_000 });
    const p = orders.find((o) => o.id === pending.id)!;
    expect(p.status).toBe("CANCELLED");
    expect(p.cancelledAt).not.toBeNull();

    expect(await prisma.clickTransaction.findUnique({ where: { id: click.id } })).toMatchObject({ state: 2, orderId: paidClick.id });
    expect(await prisma.paymeTransaction.findUnique({ where: { id: payme.id } })).toMatchObject({ state: 2, orderId: paidPayme.id });
    // Obuna — foydalanuvchining kirishi, u bilan birga o'chadi.
    expect(await prisma.subscription.count({ where: { orderId: paidClick.id } })).toBe(0);

    const after = await revenue();
    expect(after.total).toEqual(before.total);
    expect(prov(after, "CLICK").total).toEqual(prov(before, "CLICK").total);
  });

  it("markaz o'quvchisi o'chirilganda ham buyurtmalar saqlanadi", async () => {
    const s = await newUser({ type: "CENTER", login: `e2e-ret-${uniq()}`, firstName: "Markaz" });
    const o = await newOrder(s.id, "PAYME", "STANDART_7", 2_500_000);
    await http().delete(`/admin/students/${s.id}`).set(admin).expect(204);
    expect(await prisma.order.findUnique({ where: { id: o.id } })).toMatchObject({ userId: null, formerUserId: s.id, customerName: "Markaz Test", status: "PAID" });
  });

  it("o'chirilgan sinov foydalanuvchisi to'lovi ham daromadga kirmaydi (formerUserId)", async () => {
    const t = await newUser({ firstName: "Payme", lastName: "Sandbox" });
    process.env.PAYME_TEST_USERS = t.id;
    await newOrder(t.id, "CLICK", "STANDART_7", 100_000);
    const before = await revenue();
    await http().delete(`/admin/users/${t.id}`).set(admin).expect(204);
    const after = await revenue();
    expect(after.excludedTest).toEqual(before.excludedTest);
    expect(after.total).toEqual(before.total);
  });

  it("o'chirilgan foydalanuvchining bekor qilingan buyurtmasini Click to'lay olmaydi (-9)", async () => {
    const u = await newUser();
    const o = await newOrder(u.id, "CLICK", "STANDART_14", 4_800_000, "PENDING");
    await http().delete(`/admin/users/${u.id}`).set(admin).expect(204);
    const r: Record<string, string> = { click_trans_id: uniq(), service_id: SERVICE, merchant_trans_id: o.id, amount: "48000", action: "0", error: "0", sign_time: "2026-12-03 12:00:00" };
    r.sign_string = createHash("md5").update(r.click_trans_id + r.service_id + SECRET + r.merchant_trans_id + r.amount + r.action + r.sign_time).digest("hex");
    const res = await http().post("/payments/click/prepare").type("form").send(r).expect(200);
    expect(res.body.error).toBe(-9);
    expect(await prisma.order.findUnique({ where: { id: o.id } })).toMatchObject({ status: "CANCELLED", userId: null });
  });
});

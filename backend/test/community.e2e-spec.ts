import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashSecret } from "../src/admin/password";
import { AppModule } from "../src/app.module";
import { recomputeLeaderboard } from "../src/community/leaderboard";
import { LeaderboardService } from "../src/community/leaderboard.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { WeeklyResetService } from "../src/weekly-reset/weekly-reset.service";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";

// v2 5-bosqich: imtihonda tushgan savollar (limit, begona ma'lumot, xavfsiz matn, admin),
// referal (suiiste'mol), Bilimlar jangi (PII yo'q, mezonlar, reset tegmaydi), avatar (fayl turi).

const PASSWORD = "Jamoa-Parol-77";
const PHONES = { a: "+998783030001", b: "+998783030002", c: "+998783030003", d: "+998783030004" };
const NEW_PHONES = ["+998783030011", "+998783030012", "+998783030013"];
const HIDDEN_PHONE = "+998783030021";
const ADMIN = "e2e-community-admin";
const ADMIN_PASSWORD = "Community-Admin-77";

let app: INestApplication;
let prisma: PrismaService;
const auth: Record<keyof typeof PHONES, { Authorization: string }> = {} as never;
const ids: Record<keyof typeof PHONES, string> = {} as never;
const http = () => request(app.getHttpServer());

const report = (over: Record<string, unknown> = {}) => ({
  language: "uz-latn",
  category: "B",
  examDate: "2026-12-01",
  text: "Chorrahada kim birinchi o'tadi?",
  options: ["O'ngdagi", "Chapdagi", "Tramvay"],
  correctIndex: 0,
  ...over,
});

async function cleanup() {
  await prisma.user.deleteMany({ where: { phone: { in: [...Object.values(PHONES), ...NEW_PHONES, HIDDEN_PHONE] } } });
}

async function attempt(userId: string, a: { total: number; answered: number; correct: number; sec: number; status?: string }) {
  const finishedAt = new Date();
  await prisma.mockExamAttempt.create({
    data: { userId, status: a.status ?? "finished", startedAt: new Date(finishedAt.getTime() - a.sec * 1000), deadlineAt: new Date(finishedAt.getTime() + 60_000), finishedAt, total: a.total, minutes: 30, passCorrect: 27, answered: a.answered, correct: a.correct, passed: a.correct >= 27 },
  });
}

beforeAll(async () => {
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await cleanup();
  const names: Record<keyof typeof PHONES, [string, string]> = { a: ["Alisher", "Navoiyev"], b: ["Barno", "Qodirova"], c: ["Sardor", "Toshev"], d: ["Dono", "Usmonova"] };
  for (const [who, phone] of Object.entries(PHONES) as [keyof typeof PHONES, string][]) {
    const u = await prisma.user.create({ data: { phone, passwordHash: await hashSecret(PASSWORD), firstName: names[who][0], lastName: names[who][1], registeredAt: new Date(), leaderboardHidden: false } });
    ids[who] = u.id;
    const res = await http().post("/auth/login").send({ phone, password: PASSWORD }).expect(200);
    auth[who] = { Authorization: `Bearer ${(res.body as { token: string }).token}` };
  }
});

beforeEach(() => app.get(LeaderboardService).resetCache());

afterAll(async () => {
  await cleanup();
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  await app.close();
});

describe("imtihonda tushgan savollar", () => {
  it("yuborish, validatsiya, kunlik 10 ta limit, faqat o'zining ro'yxati", async () => {
    // Kelajakdagi sana, 1 variant, 7 variant, noto'g'ri toifa, javob indeksi tashqarida, takror variant.
    const bad = async (over: Record<string, unknown>) => (await http().post("/me/exam-reports").set(auth.a).send(report(over)).expect(400)).body as { code?: string };
    expect((await bad({ examDate: "2099-01-01" })).code).toBe("EXAM_REPORT_DATE_FUTURE");
    await bad({ options: ["Bitta"] });
    await bad({ options: ["1", "2", "3", "4", "5", "6", "7"] });
    await bad({ category: "Z" });
    expect((await bad({ correctIndex: 3 })).code).toBe("EXAM_REPORT_CORRECT");
    expect((await bad({ options: ["Ha", "ha"] })).code).toBe("EXAM_REPORT_OPTIONS_DUPLICATE");
    await bad({ userId: ids.b });

    // HTML/skript matn sifatida saqlanadi (bajarilmaydi, frontend matn sifatida chiqaradi), "bilmayman" — null.
    const xss = "<img src=x onerror=alert(1)> Qaysi belgi?";
    const first = (await http().post("/me/exam-reports").set(auth.a).send(report({ text: xss, correctIndex: null, comment: "  izoh\u202e " })).expect(201)).body as { id: string; text: string; correctIndex: null; comment: string; status: string };
    expect(first).toMatchObject({ text: xss, correctIndex: null, comment: "izoh", status: "sent" });

    for (let i = 1; i < 10; i++) await http().post("/me/exam-reports").set(auth.a).send(report({ text: `Savol raqam ${i}` })).expect(201);
    const over = await http().post("/me/exam-reports").set(auth.a).send(report()).expect(429);
    expect(over.body).toMatchObject({ code: "EXAM_REPORT_LIMIT" });

    const mine = (await http().get("/me/exam-reports").set(auth.a).expect(200)).body as { items: { id: string }[]; todayCount: number };
    expect(mine.items).toHaveLength(10);
    expect(mine.todayCount).toBe(10);
    const others = (await http().get("/me/exam-reports").set(auth.b).expect(200)).body as { items: unknown[] };
    expect(others.items).toHaveLength(0);
    // Foydalanuvchi admin API'ga kira olmaydi.
    await http().get("/admin/exam-reports").set(auth.a).expect(403);
  });

  it("admin: filtr, holat, rad etish sababi majburiy, foydalanuvchiga ko'rinadi; avtomatik savol yaratilmaydi", async () => {
    const questionsBefore = await prisma.question.count();
    await createTestAdmin(prisma, ADMIN, ADMIN_PASSWORD);
    const h = await adminHeaders(app, ADMIN, ADMIN_PASSWORD);
    const list = (await http().get("/admin/exam-reports?status=sent&category=B").set(h).expect(200)).body as { items: { id: string; user: { name: string }; status: string }[]; counts: Record<string, number> };
    expect(list.items.length).toBeGreaterThanOrEqual(10);
    expect(JSON.stringify(list)).not.toContain(PHONES.a);
    const id = list.items[0].id;
    expect((await http().patch(`/admin/exam-reports/${id}`).set(h).send({ status: "rejected" }).expect(400)).body).toMatchObject({ code: "EXAM_REPORT_REASON" });
    await http().patch(`/admin/exam-reports/${id}`).set(h).send({ status: "rejected", adminNote: "Bu savol bazada bor" }).expect(200);
    const id2 = list.items[1].id;
    await http().patch(`/admin/exam-reports/${id2}`).set(h).send({ status: "reviewing" }).expect(200);
    await http().patch(`/admin/exam-reports/${id2}`).set(h).send({ status: "added", questionId: "00000000-0000-4000-8000-000000000000" }).expect(400);

    const mine = (await http().get("/me/exam-reports").set(auth.a).expect(200)).body as { items: { id: string; status: string; adminNote: string | null }[] };
    expect(mine.items.find((i) => i.id === id)).toMatchObject({ status: "rejected", adminNote: "Bu savol bazada bor" });
    expect(mine.items.find((i) => i.id === id2)).toMatchObject({ status: "reviewing" });
    expect(await prisma.question.count()).toBe(questionsBefore);
  });
});

describe("referal", () => {
  it("havola kodi doimiy; ro'yxatdan o'tishda bir marta bog'lanadi; o'zini taklif va noto'g'ri kod — jim; ro'yxatda telefon yo'q", async () => {
    const r1 = (await http().get("/me/referral").set(auth.a).expect(200)).body as { code: string; joined: number };
    expect(r1.code).toMatch(/^[23456789A-HJ-NP-Z]{8}$/);
    expect(((await http().get("/me/referral").set(auth.a).expect(200)).body as { code: string }).code).toBe(r1.code);
    const reg = (phone: string, ref: string) => ({ firstName: "Yangi", lastName: "Mehmonova", phone, password: PASSWORD, passwordConfirm: PASSWORD, examStatus: "first-time", consent: true, ref });

    await http().post("/auth/register").send(reg(NEW_PHONES[0], r1.code.toLowerCase())).expect(201);
    await http().post("/auth/register").send(reg(NEW_PHONES[1], "NOTACODE")).expect(201);
    await http().post("/auth/register").send(reg(NEW_PHONES[2], r1.code)).expect(201);
    // Allaqachon bor raqam bilan qayta ro'yxatdan o'tish — 409, referal o'zgarmaydi.
    await http().post("/auth/register").send(reg(NEW_PHONES[0], r1.code)).expect(409);

    const n0 = await prisma.user.findUniqueOrThrow({ where: { phone: NEW_PHONES[0] } });
    expect(await prisma.referral.count({ where: { referredUserId: n0.id } })).toBe(1);
    // Ikkinchi marta bog'lash (boshqa taklif qiluvchi) — mumkin emas.
    const { linkReferralOnRegister } = await import("../src/community/referral.service");
    const codeB = ((await http().get("/me/referral").set(auth.b).expect(200)).body as { code: string }).code;
    expect(await linkReferralOnRegister(prisma, n0.id, codeB)).toBe(false);
    expect((await prisma.referral.findUniqueOrThrow({ where: { referredUserId: n0.id } })).referrerId).toBe(ids.a);
    // O'zini o'zi taklif.
    expect(await linkReferralOnRegister(prisma, ids.b, codeB)).toBe(false);

    await prisma.user.update({ where: { id: n0.id }, data: { paymentStatus: "PAID" } });
    const r2 = (await http().get("/me/referral").set(auth.a).expect(200)).body as { joined: number; paid: number; items: { name: string; paid: boolean }[] };
    expect(r2).toMatchObject({ joined: 2, paid: 1 });
    expect(r2.items.every((i) => i.name === "Yangi M.")).toBe(true);
    const raw = JSON.stringify(r2);
    for (const leak of [...NEW_PHONES, "Mehmonova", n0.id]) expect(raw).not.toContain(leak);
  });
});

describe("Bilimlar jangi", () => {
  it("tartib: testlar → to'g'ri → kam vaqt; yarmidan kam javob va o'ta tez urinish hisoblanmaydi; PII yo'q", async () => {
    await attempt(ids.a, { total: 30, answered: 30, correct: 25, sec: 900 });
    await attempt(ids.a, { total: 30, answered: 30, correct: 20, sec: 800 });
    await attempt(ids.b, { total: 30, answered: 30, correct: 25, sec: 900 });
    await attempt(ids.b, { total: 30, answered: 30, correct: 20, sec: 700 }); // a bilan teng, kamroq vaqt — yuqorida
    await attempt(ids.c, { total: 30, answered: 30, correct: 30, sec: 600 });
    await attempt(ids.c, { total: 30, answered: 10, correct: 10, sec: 600 }); // yarmidan kam — hisoblanmaydi
    await attempt(ids.c, { total: 30, answered: 30, correct: 30, sec: 20, status: "expired" }); // o'ta tez — hisoblanmaydi
    await attempt(ids.d, { total: 30, answered: 30, correct: 29, sec: 900 });
    await recomputeLeaderboard(prisma, Object.values(ids));

    const stat = await prisma.leaderboardStat.findUniqueOrThrow({ where: { userId: ids.c } });
    expect(stat).toMatchObject({ tests: 1, correct: 30, timeSec: 600 });

    const top = await http().get("/leaderboard?top=100").expect(200);
    expect(top.headers["cache-control"]).toContain("s-maxage=120");
    const entries = (top.body as { entries: { rank: number; name: string; tests: number; online: boolean; avatarUrl: null }[] }).entries;
    const pos = (n: string) => entries.findIndex((e) => e.name === n);
    expect(pos("Barno Q.")).toBeLessThan(pos("Alisher N."));
    // 1 testli Sardor (30 to'g'ri) 1 testli Donodan (29) yuqorida.
    expect(pos("Alisher N.")).toBeLessThan(pos("Sardor T."));
    expect(pos("Sardor T.")).toBeLessThan(pos("Dono U."));
    const raw = JSON.stringify(top.body);
    for (const leak of [...Object.values(PHONES), ...Object.values(ids), "Navoiyev", "Qodirova", "userId", "phone", "lastName"]) expect(raw).not.toContain(leak);
    expect(entries.find((e) => e.name === "Barno Q.")?.online).toBe(true);
    await http().get("/leaderboard?top=7").expect(400);

    const me = (await http().get("/me/leaderboard").set(auth.c).expect(200)).body as { entry: { rank: number; tests: number } };
    expect(me.entry).toMatchObject({ tests: 1, rank: entries[pos("Sardor T.")].rank });
  });

  it("qatnashish ixtiyoriy: standart yashirin (o'z o'rni ko'rinadi), 'Reytingda qatnashish' ro'yxatga qo'shadi", async () => {
    // Mavjud / admin yaratgan foydalanuvchi: maydon ko'rsatilmasa — yashirin.
    const u = await prisma.user.create({ data: { phone: HIDDEN_PHONE, passwordHash: await hashSecret(PASSWORD), firstName: "Mavjud", lastName: "Oquvchi", registeredAt: new Date() } });
    expect(u.leaderboardHidden).toBe(true);
    await attempt(u.id, { total: 30, answered: 30, correct: 28, sec: 900 });
    await recomputeLeaderboard(prisma, [u.id]);
    const token = ((await http().post("/auth/login").send({ phone: HIDDEN_PHONE, password: PASSWORD }).expect(200)).body as { token: string }).token;
    const own = { Authorization: `Bearer ${token}` };
    const names = async () => ((await http().get("/leaderboard?top=100").expect(200)).body as { entries: { name: string }[] }).entries.map((e) => e.name);
    expect(await names()).not.toContain("Mavjud O.");
    const mine = (await http().get("/me/leaderboard").set(own).expect(200)).body as { hidden: boolean; entry: { rank: number; tests: number } };
    expect(mine).toMatchObject({ hidden: true, entry: { tests: 1 } });
    expect(mine.entry.rank).toBeGreaterThan(0);
    await http().put("/me/leaderboard-visibility").set(own).send({ hidden: false }).expect(200);
    app.get(LeaderboardService).resetCache();
    expect(await names()).toContain("Mavjud O.");
    await prisma.user.delete({ where: { id: u.id } });
  });

  it("'Reytingda ko'rinmaslik' — ro'yxatdan chiqadi; reset'lar reytingga tegmaydi", async () => {
    await http().put("/me/leaderboard-visibility").set(auth.b).send({ hidden: true }).expect(200);
    const top = (await http().get("/leaderboard?top=100").expect(200)).body as { entries: { name: string }[] };
    expect(top.entries.some((e) => e.name === "Barno Q.")).toBe(false);
    expect((await http().get("/me/leaderboard").set(auth.b).expect(200)).body).toMatchObject({ hidden: true, entry: { rank: expect.any(Number) } }); // o'z o'rni faqat o'ziga ko'rinadi
    expect((await http().get("/me").set(auth.b).expect(200)).body).toMatchObject({ leaderboardHidden: true });
    await http().put("/me/leaderboard-visibility").set(auth.b).send({ hidden: false }).expect(200);

    const before = await prisma.leaderboardStat.findMany({ where: { userId: { in: Object.values(ids) } }, orderBy: { userId: "asc" }, select: { userId: true, tests: true, correct: true, timeSec: true } });
    const adminId = await createTestAdmin(prisma, ADMIN, ADMIN_PASSWORD);
    const reset = app.get(WeeklyResetService);
    await reset.manual(adminId, false);
    await reset.resetUser(ids.a, adminId, false);
    await reset.fullReset({ dryRun: false, adminId, weekKey: `e2e-community-full-${Date.now()}` });
    const after = await prisma.leaderboardStat.findMany({ where: { userId: { in: Object.values(ids) } }, orderBy: { userId: "asc" }, select: { userId: true, tests: true, correct: true, timeSec: true } });
    expect(after).toEqual(before);
  });
});

describe("avatar", () => {
  it("PNG/JPG → 256×256 WebP, metama'lumotsiz; soxta fayl va katta fayl rad etiladi; almashtirish, o'chirish, admin o'chirishi", async () => {
    const jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 40, b: 40 } } })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: "GPS-SIR-E2E", Artist: "Maxfiy" } } })
      .toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();

    // Kengaytmasi .png, ichi matn — rad etiladi (haqiqiy tur tekshiriladi).
    const fake = await http().post("/me/avatar").set(auth.a).attach("file", Buffer.from("<svg onload=alert(1)>"), { filename: "x.png", contentType: "image/png" }).expect(400);
    expect(fake.body).toMatchObject({ code: "AVATAR_BAD_TYPE" });
    const gif = await http().post("/me/avatar").set(auth.a).attach("file", Buffer.from("GIF89a....."), { filename: "a.jpg", contentType: "image/jpeg" }).expect(400);
    expect(gif.body).toMatchObject({ code: "AVATAR_BAD_TYPE" });
    // Buzilgan JPEG (faqat sarlavha) — o'qilmaydi.
    const broken = await http().post("/me/avatar").set(auth.a).attach("file", Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(50)]), { filename: "b.jpg" }).expect(400);
    expect(broken.body).toMatchObject({ code: "AVATAR_BAD_IMAGE" });
    await http().post("/me/avatar").set(auth.a).attach("file", Buffer.alloc(5 * 1024 * 1024 + 10, 1), { filename: "big.jpg" }).expect(413);

    const up = (await http().post("/me/avatar").set(auth.a).attach("file", jpeg, { filename: "me.jpg", contentType: "image/jpeg" }).expect(201)).body as { avatarUrl: string };
    expect(up.avatarUrl).toMatch(/^\/media\/[0-9a-f-]{36}\.webp$/);
    const img = await http().get(up.avatarUrl).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(img.headers["content-type"]).toBe("image/webp");
    const meta = await sharp(img.body as Buffer).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 256, height: 256 });
    expect(meta.exif).toBeUndefined();
    expect((img.body as Buffer).toString("latin1")).not.toContain("GPS-SIR-E2E");
    expect((await http().get("/me").set(auth.a).expect(200)).body).toMatchObject({ avatarUrl: up.avatarUrl });

    // Almashtirish — eski fayl o'chadi.
    const png = await sharp({ create: { width: 300, height: 900, channels: 4, background: { r: 0, g: 0, b: 255, alpha: 1 } } }).png().toBuffer();
    const up2 = (await http().post("/me/avatar").set(auth.a).attach("file", png, { filename: "p.png" }).expect(201)).body as { avatarUrl: string };
    expect(up2.avatarUrl).not.toBe(up.avatarUrl);
    await http().get(up.avatarUrl).expect(404);

    // Reytingda avatar ko'rinadi.
    const top = (await http().get("/leaderboard?top=100").expect(200)).body as { entries: { name: string; avatarUrl: string | null }[] };
    expect(top.entries.find((e) => e.name === "Alisher N.")?.avatarUrl).toBe(up2.avatarUrl);

    await http().delete("/me/avatar").set(auth.a).expect(200);
    await http().get(up2.avatarUrl).expect(404);
    expect((await http().get("/me").set(auth.a).expect(200)).body).toMatchObject({ avatarUrl: null });

    // Admin o'chiradi.
    const up3 = (await http().post("/me/avatar").set(auth.b).attach("file", png, { filename: "p.png" }).expect(201)).body as { avatarUrl: string };
    await http().delete(`/admin/users/${ids.b}/avatar`).set(auth.a).expect(403);
    await createTestAdmin(prisma, ADMIN, ADMIN_PASSWORD);
    const h = await adminHeaders(app, ADMIN, ADMIN_PASSWORD);
    await http().delete(`/admin/users/${ids.b}/avatar`).set(h).expect(200);
    await http().get(up3.avatarUrl).expect(404);
  });
});

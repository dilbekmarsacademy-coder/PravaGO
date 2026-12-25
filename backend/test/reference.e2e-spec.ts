import "reflect-metadata";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashSecret } from "../src/admin/password";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { BHM } from "../src/reference/reference.config";
import { configureAdminEnv } from "./helpers/admin";

// Qoidalar va belgilar: kirgan foydalanuvchilarga bepul (obunasiz ham), anonim sessiyaga yopiq;
// jarimalar bayroq bilan yashirin; ma'lumotlarda manba havolasi va tahrir sanasi bor.

const PASSWORD = "Qoida-Parol-77";
const PHONE = "+998783050001";

let app: INestApplication;
let prisma: PrismaService;
let auth: { Authorization: string };
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await prisma.user.deleteMany({ where: { phone: PHONE } });
  // Obunasiz, to'lov qilmagan oddiy foydalanuvchi.
  await prisma.user.create({ data: { phone: PHONE, passwordHash: await hashSecret(PASSWORD), firstName: "Qoida", lastName: "O'quvchi", registeredAt: new Date() } });
  const res = await http().post("/auth/login").send({ phone: PHONE, password: PASSWORD }).expect(200);
  auth = { Authorization: `Bearer ${(res.body as { token: string }).token}` };
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { phone: PHONE } });
  delete process.env.REFERENCE_FINES_ENABLED;
  await app.close();
});

describe("Qoidalar va belgilar", () => {
  it("sessiyasiz 401, anonim (ro'yxatdan o'tmagan) sessiyaga 403", async () => {
    await http().get("/reference/rules").expect(401);
    const anon = await http().post("/auth/session").expect((r) => expect([200, 201]).toContain(r.status));
    const token = (anon.body as { token?: string }).token;
    if (token) await http().get("/reference/rules").set({ Authorization: `Bearer ${token}` }).expect(403);
  });

  it("obunasiz foydalanuvchi qoidalarni oladi: 3 til, manba va tahrir sanasi", async () => {
    const res = await http().get("/reference/rules").set(auth).expect(200);
    const body = res.body as { source: { urls: Record<string, string>; editionDate: Record<string, string | null> }; chapters: { num: string; items: { num: string; text: Record<string, string> }[] }[] };
    expect(body.source.urls.cyrl).toMatch(/^https:\/\/lex\.uz\//);
    expect(body.source.editionDate.cyrl).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.chapters.length).toBe(30);
    const items = body.chapters.flatMap((c) => c.items);
    expect(items.length).toBeGreaterThan(180);
    expect(items.every((i) => i.text.cyrl)).toBe(true);
  });

  it("belgilar: bayroqsiz yashirin; yoqilganda 7 guruh, rasm varaqlari backend'da", async () => {
    const prevStaging = process.env.STAGING;
    delete process.env.STAGING;
    delete process.env.REFERENCE_SIGNS_ENABLED;
    await http().get("/reference/signs").set(auth).expect(404);
    process.env.REFERENCE_SIGNS_ENABLED = "true";
    const res = await http().get("/reference/signs").set(auth).expect(200);
    const body = res.body as { groups: { num: string; sheets: string[]; signs: { nums: string[]; name: Record<string, string> }[] }[] };
    expect(body.groups.map((g) => g.num)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    expect(body.groups.every((g) => g.signs.length > 0 && g.signs.every((s) => s.name.cyrl))).toBe(true);
    const sheet = body.groups[0].sheets[0];
    // Varaqlar backend'ning statik public/ papkasidan beriladi (main.ts useStaticAssets).
    expect(existsSync(join(process.cwd(), "public", "lex-signs", `${sheet}.jpg`))).toBe(true);
    // Kesilgan rasmlar: raqamlar matndagi bilan bir xil, fayllar joyida; rasmsizlar — aniq ro'yxat.
    const images = (res.body as { images: Record<string, { file: string; w: number; h: number }[]> }).images;
    const nums = new Set(body.groups.flatMap((g) => g.signs.flatMap((s) => s.nums)));
    for (const [num, list] of Object.entries(images)) {
      expect(nums.has(num), num).toBe(true);
      for (const img of list) expect(existsSync(join(process.cwd(), "public", "lex-signs", "s", `${img.file}.png`)), img.file).toBe(true);
    }
    expect([...nums].filter((n) => !images[n]).sort()).toEqual(["3.35", "5.15.2", "5.15.3", "5.15.4", "5.8.4", "5.8.6"]);
    delete process.env.REFERENCE_SIGNS_ENABLED;
    if (prevStaging !== undefined) process.env.STAGING = prevStaging;
  });

  it("jarimalar bayroq o'chiq bo'lsa yashirin, yoqilganda BHM va so'm hisobi uchun ma'lumot bor", async () => {
    delete process.env.REFERENCE_FINES_ENABLED;
    const prevStaging = process.env.STAGING;
    delete process.env.STAGING;
    const meta = await http().get("/reference").set(auth).expect(200);
    expect((meta.body as { tabs: { fines: boolean; signs: boolean; rules: boolean } }).tabs).toEqual({ rules: true, signs: false, fines: false });
    await http().get("/reference/fines").set(auth).expect(404);

    process.env.REFERENCE_FINES_ENABLED = "true";
    const res = await http().get("/reference/fines").set(auth).expect(200);
    const body = res.body as { bhm: typeof BHM; popular: { needsReview: boolean; articles: string[] }; articles: { num: string; parts: { bhm: { min: number; max: number } | null }[] }[] };
    expect(body.bhm.value).toBe(BHM.value);
    expect(body.bhm.source.url).toMatch(/^https:\/\/lex\.uz\//);
    expect(body.popular.needsReview).toBe(true);
    const nums = body.articles.map((a) => a.num);
    expect(body.popular.articles.every((a) => nums.includes(a))).toBe(true);
    const speeding = body.articles.find((a) => a.num === "128³");
    expect(speeding?.parts[0].bhm?.min).toBeGreaterThan(0);
    // lex.uz bilan 2026-12-25 da solishtirilgan nozik joylar (avval noto'g'ri o'qilgan edi).
    const amount = (num: string, part: number) => body.articles.find((x) => x.num === num)?.parts[part - 1].bhm;
    expect(amount("128⁴", 1)).toEqual({ min: 0.5, max: 0.5 }); // "иккидан бир баравари" = 1/2, 3 emas
    expect(amount("138", 1)?.min).toBeCloseTo(1 / 3, 10);
    expect(amount("125³", 1)).toEqual({ min: 5, max: 5, official: { min: 10, max: 10 } });
    expect(amount("127", 2)).toEqual({ min: 1, max: 3, official: { min: 3, max: 5 } });
    // Har qism uch tilda to'liq: qoidabuzarlik ham, jazo ham.
    const parts = (res.body as { articles: { parts: { offence: Record<string, string>; sanction: Record<string, string> }[] }[] }).articles.flatMap((x) => x.parts);
    expect(parts).toHaveLength(70);
    for (const p of parts) for (const l of ["cyrl", "latn", "ru"]) expect(Boolean(p.offence[l]) && (Boolean(p.sanction[l]) || !p.sanction.cyrl)).toBe(true);
    if (prevStaging !== undefined) process.env.STAGING = prevStaging;
  });
});

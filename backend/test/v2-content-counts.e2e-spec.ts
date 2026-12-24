import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashSecret } from "../src/admin/password";
import { AppModule } from "../src/app.module";
import { PUBLISHED_QUESTION_WHERE, distinctQuestions, normalizeText } from "../src/common/published-questions";
import { compareTickets, ticketNumber, ticketTitles } from "../src/common/tickets";
import { PrismaService } from "../src/prisma/prisma.service";

// v2: sonlar bitta manbadan. "Biletlar soni" — faqat biletlar guruhidan (TestGroup.isTickets,
// nomga qarab emas); "savollar soni" — barcha chiqarilgan savollar, takrorlarsiz.

const PHONE = "+998783019999";
const SLUG = "new-e2e-v2cnt-";
const PASSWORD = "Sonlar-Parol7";

let app: INestApplication;
let prisma: PrismaService;
let auth: { Authorization: string };
const groupIds: string[] = [];
const http = () => request(app.getHttpServer());

async function collection(groupId: string, n: string, questions: { text: string; options: string[]; imageUrl?: string }[], published = true) {
  return prisma.topic.create({
    data: {
      slug: `${SLUG}${groupId.slice(0, 4)}-${n}`.slice(0, 64),
      title: n,
      kind: "collection",
      published,
      groupId,
      sortOrder: 100 - Number.parseInt(n, 10) || 0,
      questions: {
        create: questions.map((q, i) => ({
          order: i + 1,
          text: q.text,
          keyword: "K",
          imageUrl: q.imageUrl ?? null,
          options: { create: q.options.map((text, j) => ({ order: j + 1, text, isCorrect: j === 0 })) },
        })),
      },
    },
  });
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await prisma.user.deleteMany({ where: { phone: PHONE } });
  await prisma.topic.deleteMany({ where: { slug: { startsWith: SLUG } } });
  await prisma.testGroup.deleteMany({ where: { name: { startsWith: "E2E cnt" } } });

  // Nomida "bilet" yo'q, lekin belgisi bor — biletlar guruhi; nomida "Biletlar" bor, belgisi yo'q — oddiy to'plam.
  const tickets = await prisma.testGroup.create({ data: { name: "E2E cnt imtihon to'plami", isTickets: true } });
  const other = await prisma.testGroup.create({ data: { name: "E2E cnt Biletlar emas (O'xshash savollar)" } });
  groupIds.push(tickets.id, other.id);
  const q = (text: string) => ({ text, options: [`${text} — to'g'ri`, `${text} — xato`] });
  const ten = await collection(tickets.id, "10-bilet", [q("Е2Е ўн")]);
  // Eskirgan ruscha nom (boshqa raqam) — raqamdan qayta yasaladi.
  await prisma.topic.update({ where: { id: ten.id }, data: { titleRu: "Билет 4" } });
  const two = await collection(tickets.id, "2-bilet", [q("Е2Е икки")]);
  await prisma.topic.update({ where: { id: two.id }, data: { titleCyrl: "2-билет", titleRu: "Билет 2" } });
  await collection(tickets.id, "1-bilet", [q("Е2Е бир"), q("Е2Е такрор")]);
  await collection(tickets.id, "3-bilet", [q("Е2Е уч")], false);
  // Oddiy to'plamda xuddi shu savolning nusxasi (boshqa id, katta harf/tinish) — takror hisoblanmaydi.
  await collection(other.id, "1", [{ text: "е2е ТАКРОР!", options: ["Е2Е такрор — xato", "Е2Е такрор — to'g'ri"] }]);

  await prisma.user.create({ data: { phone: PHONE, passwordHash: await hashSecret(PASSWORD), firstName: "Son", lastName: "Sinov", registeredAt: new Date() } });
  const res = await http().post("/auth/login").send({ phone: PHONE, password: PASSWORD }).expect(200);
  auth = { Authorization: `Bearer ${(res.body as { token: string }).token}` };
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { phone: PHONE } });
  await prisma.topic.deleteMany({ where: { slug: { startsWith: SLUG } } });
  await prisma.testGroup.deleteMany({ where: { id: { in: groupIds } } });
  await app.close();
});

describe("yagona sonlar", () => {
  it("bosh sahifa (meta) va kabinet bir xil savollar sonini beradi, takrorlarsiz", async () => {
    const meta = (await http().get("/meta/content-stats").expect(200)).body as { tickets: number; totalQuestions: number };
    const summary = (await http().get("/me/summary").set(auth).expect(200)).body as { totalQuestions: number };
    const raw = await prisma.question.count({ where: PUBLISHED_QUESTION_WHERE });
    const distinct = (await distinctQuestions(prisma, PUBLISHED_QUESTION_WHERE)).length;
    expect(meta.totalQuestions).toBe(summary.totalQuestions);
    expect(meta.totalQuestions).toBe(distinct);
    expect(distinct).toBe(raw - 1);
  });

  it("biletlar soni faqat biletlar guruhidan (nashr qilinganlari)", async () => {
    const meta = (await http().get("/meta/content-stats").expect(200)).body as { tickets: number };
    const expected = await prisma.topic.count({
      where: { kind: "collection", published: true, deletedAt: null, group: { isTickets: true, deletedAt: null }, questions: { some: { deletedAt: null } } },
    });
    expect(meta.tickets).toBe(expected);
    expect(expected).toBeGreaterThanOrEqual(3);
  });

  it("biletlar raqam bo'yicha tartiblanadi va guruh belgisi qaytadi", async () => {
    const groups = (await http().get("/collections/groups").set(auth).expect(200)).body as { id: string; isTickets: boolean; tests: { title: { uz?: string } }[] }[];
    const t = groups.find((g) => g.id === groupIds[0])!;
    expect(t.isTickets).toBe(true);
    expect(t.tests.map((x) => x.title.uz)).toEqual(["1-bilet", "2-bilet", "10-bilet"]);
    expect(groups.find((g) => g.id === groupIds[1])!.isTickets).toBe(false);
  });

  it("bilet nomlari uch tilda bir xil raqam tartibida; nom yo'q yoki eskirgan bo'lsa raqamdan", async () => {
    const groups = (await http().get("/collections/groups").set(auth).expect(200)).body as { id: string; tests: { title: { uz?: string; cyrl?: string; ru?: string } }[] }[];
    const titles = groups.find((g) => g.id === groupIds[0])!.tests.map((x) => x.title);
    expect(titles).toEqual([
      { uz: "1-bilet", cyrl: "1-билет", ru: "Билет 1" },
      { uz: "2-bilet", cyrl: "2-билет", ru: "Билет 2" },
      { uz: "10-bilet", cyrl: "10-билет", ru: "Билет 10" },
    ]);
    // Ichki slug hech bir nomda yo'q.
    expect(JSON.stringify(titles)).not.toContain(SLUG);
  });

  it("sevimli savollar: filtr va kartada bilet nomi (slug emas)", async () => {
    const groups = (await http().get("/collections/groups").set(auth).expect(200)).body as { id: string; tests: { slug: string }[] }[];
    const slug = groups.find((g) => g.id === groupIds[0])!.tests[2].slug;
    const qs = (await http().get(`/topics/${slug}/questions`).set(auth).expect(200)).body as { questions?: { id: string }[] } | { id: string }[];
    const questionId = (Array.isArray(qs) ? qs : qs.questions!)[0].id;
    const saved = await http().post("/saved").set(auth).send({ questionId, sourceMode: "practice" }).expect(201);
    expect(saved.body.topicTitle).toEqual({ uz: "10-bilet", cyrl: "10-билет", ru: "Билет 10" });
    const count = (await http().get("/saved/count").set(auth).expect(200)).body as { byTopic: { topicSlug: string; title: unknown }[] };
    expect(count.byTopic.find((g) => g.topicSlug === slug)!.title).toEqual({ uz: "10-bilet", cyrl: "10-билет", ru: "Билет 10" });
    await http().delete(`/saved/${questionId}`).set(auth);
  });

  it("yordamchilar", () => {
    expect(ticketTitles({ title: "Bilet 7", titleCyrl: null, titleRu: "" })).toEqual({ uz: "7-bilet", cyrl: "7-билет", ru: "Билет 7" });
    // Bazadagi yozilishi har xil bo'lsa ham ko'rinishi bitta.
    for (const title of ["12-BILET", "12-Bilet", "Bilet №12", "12-bilet "]) {
      expect(ticketTitles({ title, titleCyrl: "12-БИЛЕТ", titleRu: "БИЛЕТ 12" })).toEqual({ uz: "12-bilet", cyrl: "12-билет", ru: "Билет 12" });
    }
    expect(ticketTitles({ title: "Umumiy" })).toBeNull();
    expect(ticketNumber("12-билет")).toBe(12);
    expect(ticketNumber("Umumiy")).toBeNull();
    const sorted = [{ title: "10-bilet", sortOrder: 1 }, { title: "Umumiy", sortOrder: 0 }, { title: "2-bilet", sortOrder: 5 }].sort(compareTickets);
    expect(sorted.map((s) => s.title)).toEqual(["2-bilet", "10-bilet", "Umumiy"]);
    expect(normalizeText("Ўнг томонга  «бурилиш»!")).toBe("ўнг томонга бурилиш");
  });
});

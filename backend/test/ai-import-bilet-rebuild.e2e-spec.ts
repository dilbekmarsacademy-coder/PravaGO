import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module";
import { AiService } from "../src/ai/ai.service";
import { findDuplicates, findExisting, prepareSite } from "../src/ai-import/matching";
import { isTicketGroup } from "../src/ai-import/import.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { StorageService } from "../src/storage/storage.service";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";
import { makeDocx, makeImage } from "./helpers/import-fixtures";

// Biletlar: umumiy matnli, lekin boshqa rasmli savollar dublikat emas; bilet o'z savollarini
// to'liq saqlaydi ("Saytda bor" ham); chiqarilgan testi bor importda "Qayta" ularni qayta qurmaydi.
const ADMIN = "e2e-biletfix";
const PASSWORD = "Bilet-Fix-Admin-47";
const TICKETS = "E2E-Biletlar tuzatish";
const COURSE = "E2E-Kurs to'plami tuzatish";
const SITE_GROUP = "E2E-sayt savollari (bilet tuzatish)";
const GROUPS = [TICKETS, `${TICKETS} qayta`, COURSE, SITE_GROUP];

let app: INestApplication;
let prisma: PrismaService;
let admin: Record<string, string>;

const http = () => request(app.getHttpServer());

function mockReply(body: { system: { text: string }[]; messages: { content: { type: string; text?: string }[] }[] }) {
  const system = body.system[0].text;
  const lastText = [...body.messages[0].content].reverse().find((b) => b.type === "text")?.text ?? "";
  let out: unknown;
  if (system.includes("You classify files")) out = { kind: "questions_full", topics: [], questionCount: 0, script: "latn", language: "uz", reason: null };
  else if (system.includes("checking driving-licence exam questions")) {
    const items = JSON.parse(lastText) as { id: string; options: string[]; fileAnswer: number | null; text: string }[];
    out = {
      results: items.map((i) => ({
        id: i.id,
        correctIndex: i.fileAnswer ?? 0,
        doubt: null,
        guessReason: null,
        questionKey: i.text.split(" ").slice(0, 2).join(" "),
        answerKey: i.options[i.fileAnswer ?? 0].split(" ")[0],
        explanation: "Qoidaga muvofiq.",
        ru: { text: "Вопрос", options: i.options.map((_, k) => `Вариант ${k + 1}`), explanation: "Пояснение." },
        confidence: "high",
        problems: [],
      })),
    };
  } else if (system.includes("compare pairs")) out = { pairs: (JSON.parse(lastText) as { id: string }[]).map((p) => ({ id: p.id, same: true })) };
  else if (system.includes("Find ONLY overlays")) out = { boxes: [] };
  else if (system.includes("AFTER watermark removal")) out = { residue: false, smudge: false, note: null };
  else throw new Error(`kutilmagan AI so'rovi: ${system.slice(0, 60)}`);
  return { model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(out) }], usage: { input_tokens: 900, output_tokens: 150, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
}

async function stepUntil(batchId: string, done: (status: string) => boolean, max = 150) {
  let last: { status: string } = { status: "" };
  for (let i = 0; i < max; i++) {
    last = (await http().post(`/admin/ai-imports/${batchId}/step`).set(admin).expect(200)).body;
    if (done(last.status)) return last;
  }
  throw new Error(`Qadamlar tugamadi: ${JSON.stringify(last)}`);
}

async function uploadMany(group: string, files: { name: string; data: Buffer }[]): Promise<{ batchId: string; fileIds: string[] }> {
  const created = (await http().post("/admin/ai-imports").set(admin).send({ newGroupName: group, removeWatermarks: false, files: files.map((f) => ({ name: f.name, size: f.data.length })) }).expect(201)).body;
  // "Biletlar" guruhi nomidan emas, belgidan aniqlanadi (admin "Biletlar guruhi" deb belgilaydi).
  if (group.startsWith(TICKETS)) await prisma.testGroup.updateMany({ where: { name: group, deletedAt: null }, data: { isTickets: true } });
  for (let i = 0; i < files.length; i++) {
    await http().post(`/admin/ai-imports/${created.batchId}/files/${created.uploads[i].fileId}/upload`).set(admin).attach("file", files[i].data, files[i].name).expect(204);
  }
  return { batchId: created.batchId, fileIds: created.uploads.map((u: { fileId: string }) => u.fileId) };
}

async function runToReview(batchId: string, expected = "review") {
  await stepUntil(batchId, (s) => s === "ready");
  await http().post(`/admin/ai-imports/${batchId}/start`).set(admin).expect(200);
  const done = await stepUntil(batchId, (s) => s !== "processing");
  expect(done.status).toBe(expected);
  return (await http().get(`/admin/ai-imports/${batchId}`).set(admin).expect(200)).body as { tests: { id: string; title: string; status: string; questionCount: number }[] };
}

type Item = { id: string; data: { text: { latn: string } }; image: unknown; existingQuestionId?: string | null };
async function testItems(batchId: string, testId: string): Promise<Item[]> {
  return (await http().get(`/admin/ai-imports/${batchId}/tests/${testId}/questions`).set(admin).expect(200)).body.items;
}

const SITE_TEXT = "Yo'l belgisi 5.19 nimani bildiradi va qayerda o'rnatiladi?";
const SITE_OPTIONS = ["Piyodalar o'tish joyini", "Avtobus bekatini", "Turar joy dahasini"];
const GENERIC = "Chorrahani ikkinchi bo'lib kim kesib o'tadi?";
const GENERIC_OPTIONS = ["Yengil avtomobil", "Avtobus", "Tramvay"];
const SHARED = "Bu belgi qaysi transport vositalarining harakatini taqiqlaydi?";
const SHARED_OPTIONS = ["Barcha mexanik transport vositalarini", "Faqat yuk avtomobillarini", "Faqat mototsikllarni"];

/** Bilet fayli: umumiy matnli chorraha savoli (rasm `seed` bilan), ikkala biletda bir xil savol (bir xil rasm), saytdagi savol va o'z savoli. */
async function biletDocx(n: number, seed: number, correct: number) {
  const images = { [`c${n}.png`]: await makeImage({ width: 400, height: 240, seed }), [`s${n}.png`]: await makeImage({ width: 400, height: 240, seed: 7 }) };
  const opt = (list: string[], c: number) => list.map((o, k) => `${"abc"[k]}) ${o}${k === c ? "  ✓" : ""}`);
  const paras = [
    `${n}-bilet`,
    `1. ${GENERIC}`,
    { image: `c${n}.png` },
    ...opt(GENERIC_OPTIONS, correct),
    `2. ${SHARED}`,
    { image: `s${n}.png` },
    ...opt(SHARED_OPTIONS, 0),
    `3. ${SITE_TEXT}`,
    "",
    ...opt(SITE_OPTIONS, 1),
    `4. ${n}-biletning o'ziga xos savoli: qaysi tezlikda harakatlanish mumkin?`,
    "",
    ...opt([`${n * 10} km/soat`, `${n * 10 + 20} km/soat`], 0),
  ];
  return makeDocx(paras, images);
}

beforeAll(async () => {
  await configureAdminEnv();
  process.env.ANTHROPIC_API_KEY = "test-key-not-real";
  process.env.STORAGE_LOCAL_DIR = `${process.cwd()}/test/output/storage`;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await cleanup();
  await createTestAdmin(prisma, ADMIN, PASSWORD);
  admin = await adminHeaders(app, ADMIN, PASSWORD, "10.65.0.1");
  const create = vi.fn(async (body) => mockReply(body));
  (app.get(AiService) as unknown as { client: unknown }).client = { beta: { messages: { create } } };

  // Saytda allaqachon bor savol (rasmsiz, to'g'ri javob — 2-variant).
  const group = await prisma.testGroup.create({ data: { name: SITE_GROUP } });
  const topic = await prisma.topic.create({ data: { slug: `e2e-biletfix-${Date.now()}`, title: "Sayt savollari", kind: "collection", groupId: group.id } });
  await prisma.question.create({
    data: { topicId: topic.id, order: 1, text: SITE_TEXT, keyword: "", options: { create: SITE_OPTIONS.map((t, k) => ({ order: k, text: t, isCorrect: k === 1 })) } },
  });
});

async function cleanup() {
  await prisma.importBatch.deleteMany({ where: { group: { name: { in: GROUPS } } } });
  await prisma.topic.deleteMany({ where: { group: { name: { in: GROUPS } } } });
  await prisma.testGroup.deleteMany({ where: { name: { in: GROUPS } } });
}

afterAll(async () => {
  await cleanup();
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  delete process.env.ANTHROPIC_API_KEY;
  (app.get(AiService) as unknown as { client: unknown }).client = null;
  await app.close();
});

describe("dublikat qoidasi: rasm va to'g'ri javob (birlik testlar)", () => {
  const base = { text: GENERIC, options: GENERIC_OPTIONS, hasKeys: false };

  it("rasmlari har xil savollar dublikat emas (har qanday import)", () => {
    expect(findDuplicates([{ ...base, correctIndex: 0, hasImage: true, imageIds: ["img-a"], fileName: "1.docx" }, { ...base, correctIndex: 0, hasImage: true, imageIds: ["img-b"], fileName: "2.docx" }])).toHaveLength(0);
    // Bir xil rasm — dublikat (eski xatti-harakat).
    expect(findDuplicates([{ ...base, correctIndex: 0, hasImage: true, imageIds: ["img-a"], fileName: "1.docx" }, { ...base, correctIndex: 0, hasImage: true, imageIds: ["img-a"], fileName: "2.docx" }])).toHaveLength(1);
  });

  it("qat'iy rejim (Biletlar): boshqa fayl, rasm bor/yo'qligi yoki javob farq qilsa — dublikat emas", () => {
    const strict = { strict: true };
    const a = { ...base, correctIndex: 0, hasImage: true, imageIds: ["img-a"], fileName: "1.docx", fileId: "f1" };
    expect(findDuplicates([a, { ...a, fileName: "2.docx", fileId: "f2" }], strict)).toHaveLength(0);
    expect(findDuplicates([a, { ...a, hasImage: false, imageIds: [] }], strict)).toHaveLength(0);
    expect(findDuplicates([a, { ...a, correctIndex: 2 }], strict)).toHaveLength(0);
    // Bir fayl ichida aynan bir xil savol — birlashtiriladi.
    expect(findDuplicates([a, { ...a }], strict)).toHaveLength(1);
  });

  it("'Saytda bor': rasm bor/yo'qligi yoki to'g'ri javob farq qilsa — saytda bor emas", () => {
    const site = prepareSite([{ id: "q1", topicSlug: "day2-topic1", text: GENERIC, options: GENERIC_OPTIONS, hasImage: true, correct: "Avtobus" }]);
    expect(findExisting(site, GENERIC, GENERIC_OPTIONS, { hasImage: true, correct: "Avtobus" })?.questionId).toBe("q1");
    expect(findExisting(site, GENERIC, GENERIC_OPTIONS, { hasImage: false, correct: "Avtobus" })).toBeNull();
    expect(findExisting(site, GENERIC, GENERIC_OPTIONS, { hasImage: true, correct: "Tramvay" })).toBeNull();
    // Javob noma'lum — faqat matn va rasm bo'yicha (eski xatti-harakat).
    expect(findExisting(site, GENERIC, GENERIC_OPTIONS, { hasImage: true, correct: null })?.questionId).toBe("q1");
    expect(findExisting(site, GENERIC, GENERIC_OPTIONS)?.questionId).toBe("q1");
  });

  it("Biletlar to'plami nomidan emas, barqaror belgidan aniqlanadi", () => {
    expect(isTicketGroup({ isTickets: true })).toBe(true);
    expect(isTicketGroup({ isTickets: false })).toBe(false);
    expect(isTicketGroup(null)).toBe(false);
  });
});

describe("AI import oqimi", () => {
  it("Biletlar: har bilet 4 savolini to'liq saqlaydi (boshqa rasmli chorraha savoli, umumiy savol, 'saytda bor' savol)", async () => {
    const { batchId } = await uploadMany(TICKETS, [
      { name: "41-bilet.docx", data: await biletDocx(41, 101, 0) },
      { name: "42-bilet.docx", data: await biletDocx(42, 202, 2) },
    ]);
    const detail = await runToReview(batchId);
    expect(detail.tests).toHaveLength(2);
    for (const t of detail.tests) {
      expect(t.questionCount).toBe(4);
      const items = await testItems(batchId, t.id);
      expect(items.map((i) => i.data.text.latn)).toContain(GENERIC);
      expect(items.map((i) => i.data.text.latn)).toContain(SHARED);
      expect(items.map((i) => i.data.text.latn)).toContain(SITE_TEXT);
    }
    const rows = await prisma.importQuestion.findMany({ where: { batchId } });
    expect(rows.filter((r) => r.duplicateOfId)).toHaveLength(0);
    // "Saytda bor" savol biletga qo'shilgan, lekin belgisi saqlangan.
    const site = rows.filter((r) => r.existingQuestionId);
    expect(site).toHaveLength(2);
    expect(site.every((r) => !r.deleted)).toBe(true);
  });

  it("kurs to'plami: boshqa rasmli savol saqlanadi, bir xil rasmli umumiy savol birlashadi, 'saytda bor' yashiriladi (eski tartib)", async () => {
    const { batchId } = await uploadMany(COURSE, [
      { name: "a.docx", data: await biletDocx(51, 303, 0) },
      { name: "b.docx", data: await biletDocx(52, 404, 2) },
    ]);
    await runToReview(batchId);
    const rows = await prisma.importQuestion.findMany({ where: { batchId } });
    const text = (r: (typeof rows)[number]) => (r.data as { text: { latn: string } }).text.latn;
    expect(rows.filter((r) => text(r) === GENERIC && !r.deleted)).toHaveLength(2);
    expect(rows.filter((r) => text(r) === SHARED && r.duplicateOfId)).toHaveLength(1);
    // Ikki fayldagi bir xil savol: biri asosiy ("saytda bor" — yashirin), ikkinchisi unga dublikat.
    const site = rows.filter((r) => text(r) === SITE_TEXT);
    expect(site).toHaveLength(2);
    expect(site.filter((r) => !r.duplicateOfId).every((r) => r.existingQuestionId && r.deleted)).toBe(true);
    expect(site.filter((r) => r.duplicateOfId)).toHaveLength(1);
  });

  it("chiqarilgan testi bor importda 'Qayta': chiqarilgan test va bog'lanishi saqlanadi, faqat xato fayl qo'shiladi", async () => {
    const bad = await makeDocx(["44-bilet", "1. Savol?", "~ Ha  ✓", "~ Yo'q", "2. Savol?", "~ Ha  ✓", "~ Yo'q", "3. Savol?", "~ Ha  ✓", "~ Yo'q", "To‘g‘ri javob: Ha", "To‘g‘ri javob: Ha", "To‘g‘ri javob: Ha"]);
    const { batchId, fileIds } = await uploadMany(`${TICKETS} qayta`, [
      { name: "43-bilet.docx", data: await biletDocx(43, 505, 1) },
      { name: "44-bilet.docx", data: bad },
    ]);
    // Bitta fayl xato — "partial_error" (eski tartib).
    const first = await runToReview(batchId, "partial_error");
    expect(first.tests).toHaveLength(1);
    const testId = first.tests[0].id;
    const items = await testItems(batchId, testId);
    for (const it of items) await http().post(`/admin/ai-imports/questions/${it.id}/approve`).set(admin).send({ approved: true }).expect(204);
    await http().post(`/admin/ai-imports/${batchId}/tests/${testId}/publish`).set(admin).expect(200);
    const published = await prisma.importTest.findUniqueOrThrow({ where: { id: testId } });
    expect(published.status).toBe("approved");
    const topicQuestions = await prisma.question.findMany({ where: { topicId: published.publishedTopicId! }, select: { id: true } });
    expect(topicQuestions).toHaveLength(4);
    const beforeRows = (await prisma.importQuestion.findMany({ where: { testId }, select: { id: true } })).map((r) => r.id).sort();

    // Xato fayl tuzatildi (masalan, parser yangilandi) — "Qayta".
    const errFile = await prisma.importFile.findUniqueOrThrow({ where: { id: fileIds[1] } });
    expect(errFile.status).toBe("error");
    await app.get(StorageService).put(errFile.storageKey!, await biletDocx(44, 606, 0), "application/octet-stream");
    await http().post(`/admin/ai-imports/${batchId}/files/${errFile.id}/retry`).set(admin).expect(201);
    const second = await runToReview(batchId);

    expect(second.tests).toHaveLength(2);
    const kept = await prisma.importTest.findUniqueOrThrow({ where: { id: testId } });
    expect(kept).toMatchObject({ status: "approved", publishedTopicId: published.publishedTopicId });
    expect((await prisma.importQuestion.findMany({ where: { testId }, select: { id: true } })).map((r) => r.id).sort()).toEqual(beforeRows);
    expect(await prisma.question.count({ where: { topicId: published.publishedTopicId!, deletedAt: null } })).toBe(4);
    const added = second.tests.find((t) => t.id !== testId)!;
    expect(added.status).toBe("draft");
    // Yangi bilet ham to'liq: chiqarilgan 43-biletdagi umumiy va "saytda bor" savollar ham qoladi.
    expect(added.questionCount).toBe(4);
    const stats = (await prisma.importBatch.findUniqueOrThrow({ where: { id: batchId } })).stats as { builtFileIds?: string[] };
    expect([...(stats.builtFileIds ?? [])].sort()).toEqual([...fileIds].sort());
  });
});

import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { Prisma } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService } from "../src/auth/auth.service";
import { applyAnalysis, draftExplanation, ImportService, needsReview } from "../src/ai-import/import.service";
import { applyOptionEdit } from "../src/ai-import/option-edit";
import type { QDraft, Texts } from "../src/ai-import/types";
import { latinToCyrillic } from "../src/common/translit";
import { PrismaService } from "../src/prisma/prisma.service";
import { adminHeaders, configureAdminEnv, createTestAdmin, proxyHeaders } from "./helpers/admin";

// AI import tekshiruvi: admin variantlar va to'g'ri javob ustidan to'liq nazorat qiladi.
// Fayl/AI qiymatlari — boshlang'ich taxmin; admin qarori ustun va saytga aynan shu chiqadi.
const ADMIN = "e2e-optedit";
const PASSWORD = "Opt-Edit-Admin-61";
const GROUP = "E2E-Variant tahriri to'plami";

let app: INestApplication;
let prisma: PrismaService;
let admin: Record<string, string>;
let user: { Authorization: string };
let groupId: string;
let batchId: string;
let testId: string;

const http = () => request(app.getHttpServer());

const T = (latn: string, ru = ""): Texts => ({ latn, cyrl: latinToCyrillic(latn), ru });

function draft(over: Partial<QDraft> = {}): QDraft {
  return {
    text: T("Variant tahriri sinov savoli: chorrahada kim birinchi o'tadi?", "Кто проезжает первым?"),
    options: [T("Tramvay", "Трамвай"), T("Yengil avtomobil", "Легковой автомобиль"), T("Yuk avtomobili", "Грузовой автомобиль"), T("Avtobus", "Автобус")],
    script: "latn",
    correctIndex: 0,
    correctSource: "file",
    correctBy: "symbol",
    aiDoubt: null,
    aiReason: null,
    keywords: { question: "chorrahada", answer: null, source: "file" },
    explanation: T("Tramvay relssiz transport vositalariga nisbatan ustunlikka ega.", "Трамвай имеет преимущество."),
    explanationSource: "ai",
    confidence: "high",
    problems: [],
    ruNeedsReview: true,
    sources: [{ fileId: "f", fileName: "savollar.docx", part: "question" }],
    matchScore: null,
    matchCandidate: null,
    existsOnSite: null,
    analysisAttempts: 1,
    edited: false,
    ...over,
  };
}

async function makeQuestion(over: Partial<QDraft> = {}, extra: Partial<Prisma.ImportQuestionUncheckedCreateInput> = {}) {
  const last = await prisma.importQuestion.count({ where: { testId } });
  return prisma.importQuestion.create({
    data: { batchId, testId, order: last + 1, number: last + 1, data: draft(over) as unknown as Prisma.InputJsonValue, matchStatus: "same_file", analyzed: true, ...extra },
  });
}

async function dataOf(id: string): Promise<QDraft> {
  return (await prisma.importQuestion.findUniqueOrThrow({ where: { id } })).data as unknown as QDraft;
}

const keep = (d: QDraft, from: number, lang?: "latn" | "cyrl" | "ru") => ({ from, text: d.options[from], ...(lang ? { lang } : {}) });

beforeAll(async () => {
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await createTestAdmin(prisma, ADMIN, PASSWORD);
  admin = await adminHeaders(app, ADMIN, PASSWORD, "10.61.0.1");
  const { token } = await app.get(AuthService).createAnonymousSession();
  user = { Authorization: `Bearer ${token}` };
  const group = await prisma.testGroup.create({ data: { name: GROUP } });
  groupId = group.id;
  const batch = await prisma.importBatch.create({ data: { groupId, status: "review", stage: "done" } });
  batchId = batch.id;
  testId = (await prisma.importTest.create({ data: { batchId, groupId, title: "E2E variant tahriri testi" } })).id;
});

afterAll(async () => {
  await prisma.importBatch.deleteMany({ where: { group: { name: GROUP } } });
  await prisma.topic.deleteMany({ where: { group: { name: GROUP } } });
  await prisma.testGroup.deleteMany({ where: { name: GROUP } });
  await prisma.auditLog.deleteMany({ where: { admin: { login: ADMIN } } });
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  await app.close();
});

describe("AI import: variantlar va to'g'ri javob ustidan admin nazorati", () => {
  it("ruxsatsiz: o'quvchi sessiyasi, proxy'siz va sessiyasiz so'rov rad etiladi", async () => {
    const q = await makeQuestion();
    const d = await dataOf(q.id);
    const body = { options: [keep(d, 0), keep(d, 1)] };
    await http().put(`/admin/ai-imports/questions/${q.id}/options`).set(user).send(body).expect(403);
    await http().put(`/admin/ai-imports/questions/${q.id}/options`).send(body).expect(403);
    await http().put(`/admin/ai-imports/questions/${q.id}/options`).set(proxyHeaders("10.61.0.2")).send(body).expect(401);
    expect((await dataOf(q.id)).options).toHaveLength(4);
  });

  it("bir nechta variantni birdaniga o'chirish; to'g'ri javob saqlanadi va yangi tartibda topiladi", async () => {
    const q = await makeQuestion({ correctIndex: 2 });
    const d = await dataOf(q.id);
    const res = await http()
      .put(`/admin/ai-imports/questions/${q.id}/options`)
      .set(admin)
      .send({ options: [keep(d, 1), keep(d, 2)] })
      .expect(200);
    expect(res.body.summary.removed).toEqual([0, 3]);
    const after = await dataOf(q.id);
    expect(after.options.map((o) => o.latn)).toEqual(["Yengil avtomobil", "Yuk avtomobili"]);
    expect(after.correctIndex).toBe(1);
    // Javob o'zgarmadi — manba fayldagidek, lekin variantlar admin tahriri.
    expect(after.correctSource).toBe("file");
    expect(after.optionsEdited).toBe(true);
    expect(after.original?.options).toHaveLength(4);
  });

  it("kamida 2 variant qolishi shart; bo'sh matn, takror va chegaradan tashqari indeks rad etiladi", async () => {
    const q = await makeQuestion();
    const d = await dataOf(q.id);
    const url = `/admin/ai-imports/questions/${q.id}/options`;
    await http().put(url).set(admin).send({ options: [keep(d, 0)] }).expect(400);
    await http().put(url).set(admin).send({ options: [keep(d, 0), { from: null, text: { latn: "  ", cyrl: "", ru: "" }, lang: "latn" }] }).expect(400);
    await http().put(url).set(admin).send({ options: [keep(d, 0), { from: null, text: { latn: "tramvay", cyrl: "", ru: "" }, lang: "latn" }] }).expect(400);
    await http().put(url).set(admin).send({ options: [keep(d, 0), keep(d, 0)] }).expect(400);
    await http().put(url).set(admin).send({ options: [keep(d, 0), keep(d, 1)], correctIndex: 2 }).expect(400);
    const seven = Array.from({ length: 7 }, (_, i) => ({ from: null, text: { latn: `Variant ${i}`, cyrl: "", ru: "" }, lang: "latn" }));
    await http().put(url).set(admin).send({ options: seven }).expect(400);
    expect((await dataOf(q.id)).options).toHaveLength(4);
  });

  it("to'g'ri javob o'chirilsa — yangi javob tanlanmaguncha tasdiqlash bloklanadi; izoh eskiradi", async () => {
    const q = await makeQuestion({ correctIndex: 0 });
    const d = await dataOf(q.id);
    const res = await http()
      .put(`/admin/ai-imports/questions/${q.id}/options`)
      .set(admin)
      .send({ options: [keep(d, 1), keep(d, 2), keep(d, 3)] })
      .expect(200);
    expect(res.body.summary.correctRemoved).toBe(true);
    const after = await dataOf(q.id);
    expect(after.correctIndex).toBeNull();
    expect(after.explanationStale).toBe(true);
    await http().post(`/admin/ai-imports/questions/${q.id}/approve`).set(admin).send({ approved: true }).expect(400);
    // Yangi javob tanlanadi — tasdiqlash mumkin.
    await http().patch(`/admin/ai-imports/questions/${q.id}`).set(admin).send({ correctIndex: 1 }).expect(200);
    const chosen = await dataOf(q.id);
    expect(chosen.correctIndex).toBe(1);
    expect(chosen.correctSource).toBe("admin");
    await http().post(`/admin/ai-imports/questions/${q.id}/approve`).set(admin).send({ approved: true }).expect(204);
  });

  it("fayl javobini bekor qilish: admin boshqa variantni tanlaydi — manba admin, ogohlantirishlar yopiladi, fayldagi javob ko'rinadi", async () => {
    const q = await makeQuestion({ correctIndex: 0, aiDoubt: "AI boshqa variantni to'g'ri deb hisobladi: F2", confidence: "low" }, { conflict: [{ fileName: "a.docx", answer: "F1" }, { fileName: "b.docx", answer: "F2" }] as unknown as Prisma.InputJsonValue });
    const d0 = await dataOf(q.id);
    expect(needsReview(d0, "same_file", true)).toBe(true);
    await http().patch(`/admin/ai-imports/questions/${q.id}`).set(admin).send({ correctIndex: 1 }).expect(200);
    const row = await prisma.importQuestion.findUniqueOrThrow({ where: { id: q.id } });
    const d = row.data as unknown as QDraft;
    expect(d.correctIndex).toBe(1);
    expect(d.correctSource).toBe("admin");
    expect(d.aiDoubt).toBeNull();
    expect(row.conflict).toBeNull();
    expect(d.explanationStale).toBe(true);
    expect(needsReview(d, row.matchStatus, false)).toBe(false);
    const list = await http().get(`/admin/ai-imports/${batchId}/tests/${testId}/questions?filter=all`).set(admin).expect(200);
    const item = (list.body.items as { id: string; review: boolean; adminOverride: boolean; fileAnswer: { index: number; text: Texts; found: boolean } }[]).find((i) => i.id === q.id)!;
    expect(item.review).toBe(false);
    expect(item.adminOverride).toBe(true);
    expect(item.fileAnswer).toMatchObject({ index: 0, found: true });
    expect(item.fileAnswer.text.latn).toBe("Tramvay");
  });

  it("AI taxmini / javob fayli topilmadi holatida admin javobni belgilaydi", async () => {
    const q = await makeQuestion({ correctIndex: 3, correctSource: "ai", correctBy: null, aiReason: "Hech bir faylda topilmadi — AI taxmini", confidence: "low" }, { matchStatus: "unmatched" });
    expect(needsReview(await dataOf(q.id), "unmatched", false)).toBe(true);
    await http().patch(`/admin/ai-imports/questions/${q.id}`).set(admin).send({ correctIndex: 3 }).expect(200);
    const d = await dataOf(q.id);
    expect(d.correctSource).toBe("admin");
    expect(needsReview(d, "unmatched", false)).toBe(false);
    // Javob matni o'zgarmadi — izoh eskirmaydi.
    expect(d.explanationStale).toBeFalsy();
    const list = await http().get(`/admin/ai-imports/${batchId}/tests/${testId}/questions?filter=all`).set(admin).expect(200);
    expect((list.body.items as { id: string; fileAnswer: { found: boolean } }[]).find((i) => i.id === q.id)!.fileAnswer.found).toBe(false);
  });

  it("variant qo'shish va tahrirlash: uch til sinxron (lotin → kirill, kirill → lotin), ruscha bo'sh — 'ruscha yo'q'", async () => {
    const q = await makeQuestion({ correctIndex: 0 });
    const d = await dataOf(q.id);
    const res = await http()
      .put(`/admin/ai-imports/questions/${q.id}/options`)
      .set(admin)
      .send({
        options: [
          keep(d, 0),
          { from: 1, text: { ...d.options[1], latn: "Yengil avtomobil o'ngdan" }, lang: "latn" },
          { from: 2, text: { ...d.options[2], cyrl: "Мотоцикл" }, lang: "cyrl" },
          { from: 3, text: { ...d.options[3], ru: "Автобус (маршрутный)" }, lang: "ru" },
          { from: null, text: { latn: "Hech kim", cyrl: "", ru: "" }, lang: "latn" },
        ],
      })
      .expect(200);
    expect(res.body.summary.added).toBe(1);
    const after = await dataOf(q.id);
    expect(after.options).toHaveLength(5);
    expect(after.options[1]).toEqual({ latn: "Yengil avtomobil o'ngdan", cyrl: latinToCyrillic("Yengil avtomobil o'ngdan"), ru: "" });
    expect(after.options[2].cyrl).toBe("Мотоцикл");
    expect(after.options[2].latn).toBe("Mototsikl");
    expect(after.options[2].ru).toBe("");
    expect(after.options[3]).toEqual({ latn: "Avtobus", cyrl: latinToCyrillic("Avtobus"), ru: "Автобус (маршрутный)" });
    expect(after.options[4]).toEqual({ latn: "Hech kim", cyrl: latinToCyrillic("Hech kim"), ru: "" });
    expect(after.ruNeedsReview).toBe(true);
    const list = await http().get(`/admin/ai-imports/${batchId}/tests/${testId}/questions?filter=all`).set(admin).expect(200);
    expect((list.body.items as { id: string; ruMissing: boolean }[]).find((i) => i.id === q.id)!.ruMissing).toBe(true);
  });

  it("tartibni o'zgartirish: to'g'ri javob variant bilan birga ko'chadi", async () => {
    const q = await makeQuestion({ correctIndex: 1 });
    const d = await dataOf(q.id);
    await http()
      .put(`/admin/ai-imports/questions/${q.id}/options`)
      .set(admin)
      .send({ options: [keep(d, 3), keep(d, 2), keep(d, 1), keep(d, 0)] })
      .expect(200);
    const after = await dataOf(q.id);
    expect(after.options.map((o) => o.latn)).toEqual(["Avtobus", "Yuk avtomobili", "Yengil avtomobil", "Tramvay"]);
    expect(after.correctIndex).toBe(2);
    expect(after.options[after.correctIndex!].ru).toBe("Легковой автомобиль");
  });

  it("variant tahriri savol tasdig'ini bekor qiladi; chiqarilgan testda tahrir rad etiladi", async () => {
    const q = await makeQuestion();
    await http().post(`/admin/ai-imports/questions/${q.id}/approve`).set(admin).send({ approved: true }).expect(204);
    const d = await dataOf(q.id);
    await http().put(`/admin/ai-imports/questions/${q.id}/options`).set(admin).send({ options: [keep(d, 0), keep(d, 1), keep(d, 2)] }).expect(200);
    expect((await prisma.importQuestion.findUniqueOrThrow({ where: { id: q.id } })).approved).toBe(false);

    const doneTest = await prisma.importTest.create({ data: { batchId, groupId, title: "E2E chiqarilgan", status: "approved" } });
    const locked = await prisma.importQuestion.create({ data: { batchId, testId: doneTest.id, order: 1, data: draft() as unknown as Prisma.InputJsonValue, matchStatus: "same_file", analyzed: true } });
    const ld = await dataOf(locked.id);
    await http().put(`/admin/ai-imports/questions/${locked.id}/options`).set(admin).send({ options: [keep(ld, 0), keep(ld, 1)] }).expect(400);
    await http().patch(`/admin/ai-imports/questions/${locked.id}`).set(admin).send({ correctIndex: 1 }).expect(400);
    expect((await dataOf(locked.id)).options).toHaveLength(4);
    await prisma.importTest.delete({ where: { id: doneTest.id } });
  });

  it("audit jurnali: kim, qaysi savol, nima o'zgardi (oldin / keyin)", async () => {
    const q = await makeQuestion({ correctIndex: 0 });
    const d = await dataOf(q.id);
    await http()
      .put(`/admin/ai-imports/questions/${q.id}/options`)
      .set(admin)
      .send({ options: [keep(d, 0), keep(d, 1), keep(d, 3)], correctIndex: 2 })
      .expect(200);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "ai_import.options_edited", entityId: q.id }, include: { admin: true } });
    expect(log.admin?.login).toBe(ADMIN);
    expect(log.entityType).toBe("ai_import_question");
    expect(log.before).toMatchObject({ options: ["Tramvay", "Yengil avtomobil", "Yuk avtomobili", "Avtobus"], correctIndex: 0, correctSource: "file" });
    expect(log.after).toMatchObject({ options: ["Tramvay", "Yengil avtomobil", "Avtobus"], correctIndex: 2, correctSource: "admin", removed: [2], added: 0 });
    await http().patch(`/admin/ai-imports/questions/${q.id}`).set(admin).send({ correctIndex: 1 }).expect(200);
    const edit = await prisma.auditLog.findFirstOrThrow({ where: { action: "ai_import.question_edited", entityId: q.id }, orderBy: { createdAt: "desc" } });
    expect(edit.before).toMatchObject({ correctIndex: 2 });
    expect(edit.after).toMatchObject({ correctIndex: 1, correctSource: "admin" });
  });

  it("'Fayldagi javoblarni tasdiqlash' admin o'zgartirgan savollarga tegmaydi", async () => {
    const t = await prisma.importTest.create({ data: { batchId, groupId, title: "E2E bulk" } });
    const plain = await prisma.importQuestion.create({ data: { batchId, testId: t.id, order: 1, data: draft() as unknown as Prisma.InputJsonValue, matchStatus: "same_file", analyzed: true } });
    const edited = await prisma.importQuestion.create({ data: { batchId, testId: t.id, order: 2, data: draft() as unknown as Prisma.InputJsonValue, matchStatus: "same_file", analyzed: true } });
    const d = await dataOf(edited.id);
    await http().put(`/admin/ai-imports/questions/${edited.id}/options`).set(admin).send({ options: [keep(d, 0), keep(d, 1)] }).expect(200);
    const res = await http().post(`/admin/ai-imports/${batchId}/tests/${t.id}/approve-file-answers`).set(admin).expect(200);
    expect(res.body).toEqual({ approved: 1, remaining: 1 });
    expect((await prisma.importQuestion.findUniqueOrThrow({ where: { id: plain.id } })).approved).toBe(true);
    const e = await prisma.importQuestion.findUniqueOrThrow({ where: { id: edited.id } });
    expect(e.approved).toBe(false);
    expect((e.data as unknown as QDraft).options).toHaveLength(2);
    await prisma.importTest.delete({ where: { id: t.id } });
  });

  it("qayta AI tahlili admin javobi va variantlarini qayta yozmaydi", () => {
    const d = draft({ correctIndex: 0 });
    applyOptionEdit(d, [{ from: 0, text: d.options[0] }, { from: 2, text: { ...d.options[2], ru: "Грузовик" }, lang: "ru" }, { from: null, text: T("Velosiped"), lang: "latn" }], 1);
    applyAnalysis(d, {
      correctIndex: 0,
      doubt: "AI fikricha F1",
      guessReason: null,
      questionKey: null,
      answerKey: null,
      explanation: "Yangi izoh",
      ru: { text: "Вопрос", options: ["А", "Б", "В"], explanation: "Пояснение" },
      confidence: "low",
      problems: [],
    });
    expect(d.correctIndex).toBe(1);
    expect(d.correctSource).toBe("admin");
    expect(d.aiDoubt).toBeNull();
    expect(d.confidence).toBe("high");
    expect(d.options.map((o) => o.latn)).toEqual(["Tramvay", "Yuk avtomobili", "Velosiped"]);
    // Admin yozgan ruschalar saqlanadi, faqat bo'shi to'ldiriladi.
    expect(d.options.map((o) => o.ru)).toEqual(["Трамвай", "Грузовик", "В"]);
  });

  it("'Qayta' (qayta qurish): admin tahrirlari savol matni bo'yicha tiklanadi", async () => {
    const b = await prisma.importBatch.create({ data: { groupId, status: "review", stage: "done" } });
    const structure = {
      headings: [],
      answerKeys: [],
      keywords: [],
      questions: [1, 2].map((n) => ({
        number: n,
        text: n === 1 ? "Qayta qurish sinovi: bu yo'l belgisi nimani bildiradi?" : "Qayta qurish sinovi: piyodalar o'tish joyida haydovchi nima qiladi?",
        options: n === 1 ? ["To'xtash taqiqlangan", "Kirish taqiqlangan", "Burilish taqiqlangan"] : ["Tezlikni oshiradi", "Piyodaga yo'l beradi", "Signal chaladi"],
        correctIndex: 0,
        correctBy: "symbol",
        imageRefs: [],
        day: null,
        topicNumber: null,
        topicTitle: null,
        questionKey: null,
        answerKey: null,
        explanation: null,
        notes: [],
      })),
    };
    await prisma.importFile.create({ data: { batchId: b.id, name: "qayta.docx", status: "classified", kind: "questions_full", extracted: { structure, preview: "", script: "latn", title: null, images: {} } as unknown as Prisma.InputJsonValue } });
    const imports = app.get(ImportService);
    await imports.buildDrafts(await imports.batchOrThrow(b.id));
    const rows = await prisma.importQuestion.findMany({ where: { batchId: b.id, deleted: false }, orderBy: { order: "asc" } });
    expect(rows).toHaveLength(2);
    const d = rows[0].data as unknown as QDraft;
    await http()
      .put(`/admin/ai-imports/questions/${rows[0].id}/options`)
      .set(admin)
      .send({ options: [keep(d, 1), keep(d, 2), { from: null, text: { latn: "Hammasi taqiqlangan", cyrl: "", ru: "" }, lang: "latn" }], correctIndex: 2 })
      .expect(200);
    const detail = await http().get(`/admin/ai-imports/${b.id}`).set(admin).expect(200);
    expect(detail.body.adminEditedCount).toBe(1);

    await imports.buildDrafts(await imports.batchOrThrow(b.id));
    const again = await prisma.importQuestion.findMany({ where: { batchId: b.id, deleted: false }, orderBy: { order: "asc" } });
    expect(again).toHaveLength(2);
    const r = again[0].data as unknown as QDraft;
    expect(r.options.map((o) => o.latn)).toEqual(["Kirish taqiqlangan", "Burilish taqiqlangan", "Hammasi taqiqlangan"]);
    expect(r.correctIndex).toBe(2);
    expect(r.correctSource).toBe("admin");
    expect((again[1].data as unknown as QDraft).optionsEdited).toBeFalsy();
    const stats = (await imports.batchOrThrow(b.id)).stats as { adminEdits?: { restored: number; lost: number } };
    expect(stats.adminEdits).toEqual({ restored: 1, lost: 0 });
    await prisma.importBatch.delete({ where: { id: b.id } });
  });

  it("tasdiqlash va chiqarish: saytga admin variantlari va javobi aynan chiqadi; eskirgan izoh yashirin", async () => {
    const t = await prisma.importTest.create({ data: { batchId, groupId, title: "E2E chiqarish (admin tahriri)" } });
    const mk = (over: Partial<QDraft>, order: number) => prisma.importQuestion.create({ data: { batchId, testId: t.id, order, data: draft(over) as unknown as Prisma.InputJsonValue, matchStatus: "same_file", analyzed: true } });
    const a = await mk({ text: T("Chiqarish sinovi A: qaysi transport ustun?") }, 1);
    const b = await mk({ text: T("Chiqarish sinovi B: qaysi transport ustun?") }, 2);
    const c = await mk({ text: T("Chiqarish sinovi C: qaysi transport ustun?") }, 3);
    const da = await dataOf(a.id);
    // A: ikki variant o'chirildi, bittasi qo'shildi, javob admin tanlovi (izoh eskiradi).
    await http()
      .put(`/admin/ai-imports/questions/${a.id}/options`)
      .set(admin)
      .send({ options: [keep(da, 3), keep(da, 0), { from: null, text: { latn: "Velosiped", cyrl: "", ru: "Велосипед" }, lang: "latn" }], correctIndex: 2 })
      .expect(200);
    // B: javob almashtirildi, izoh admin tomonidan ko'rib tasdiqlandi.
    await http().patch(`/admin/ai-imports/questions/${b.id}`).set(admin).send({ correctIndex: 3 }).expect(200);
    expect((await dataOf(b.id)).explanationStale).toBe(true);
    await http().patch(`/admin/ai-imports/questions/${b.id}`).set(admin).send({ confirmExplanation: true }).expect(200);
    for (const q of [a, b, c]) await http().post(`/admin/ai-imports/questions/${q.id}/approve`).set(admin).send({ approved: true }).expect(204);

    const pub = await http().post(`/admin/ai-imports/${batchId}/tests/${t.id}/publish`).set(admin).expect(200);
    const questions = await prisma.question.findMany({ where: { topicId: pub.body.topicId }, orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } });
    expect(questions).toHaveLength(3);
    const [qa, qb, qc] = questions;
    expect(qa.options.map((o) => o.textLatn)).toEqual(["Avtobus", "Tramvay", "Velosiped"]);
    expect(qa.options.map((o) => o.text)).toEqual([latinToCyrillic("Avtobus"), latinToCyrillic("Tramvay"), latinToCyrillic("Velosiped")]);
    expect(qa.options.map((o) => o.isCorrect)).toEqual([false, false, true]);
    expect(qa.options[2].textRu).toBe("Велосипед");
    expect(qa.explanationApproved).toBe(false);
    expect(qb.options.findIndex((o) => o.isCorrect)).toBe(3);
    expect(qb.explanationApproved).toBe(true);
    expect(qc.options.findIndex((o) => o.isCorrect)).toBe(0);
    expect(qc.explanationApproved).toBe(true);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "ai_import.test_published", entityId: pub.body.topicId } });
    expect(log.after).toMatchObject({ adminAnswers: 2, optionsEditedByAdmin: 1, staleExplanationsHidden: 1 });
  });
});

// Regressiya: fayldan olingan izoh qoralamaga `script` maydoni bilan tushgan edi ("O'xshash savollar"
// importi). Kartadagi "Saqlash" izohni qaytarib yuborganda DTO "explanation.property script should not
// exist" bilan rad etardi. DTO qat'iy qoladi (whitelist), qoralama esa uch til maydonlari bilan.
describe("Izoh `script` maydoni bilan (fayldan olingan izoh) — regressiya", () => {
  /** Production'dagi eski qoralama shakli: izohda ortiqcha `script`. */
  const withScript = (latn: string) => ({ ...T(latn), script: "latn" }) as unknown as Texts;

  it("yangi qoralama izohi faqat cyrl/latn/ru (script yo'q)", () => {
    expect(draftExplanation("Tramvay ustun turadi.")).toEqual({ latn: "Tramvay ustun turadi.", cyrl: latinToCyrillic("Tramvay ustun turadi."), ru: "" });
    expect(Object.keys(draftExplanation("Трамвай устун туради.")!).sort()).toEqual(["cyrl", "latn", "ru"]);
    expect(draftExplanation(null)).toBeNull();
  });

  it("eski qoralama: variantlar, javob, 'Izoh to'g'ri', izoh bilan saqlash (uch til), tasdiqlash va chiqarish ishlaydi", async () => {
    const t = await prisma.importTest.create({ data: { batchId, groupId, title: "E2E izoh script regressiyasi" } });
    const mk = (order: number) =>
      prisma.importQuestion.create({
        data: { batchId, testId: t.id, order, data: draft({ text: T(`Izoh script sinovi ${order}: kim birinchi o'tadi?`), explanation: withScript("Fayldagi izoh: tramvay ustun."), explanationSource: "file" }) as unknown as Prisma.InputJsonValue, matchStatus: "same_file", analyzed: true },
      });
    const a = await mk(1);
    const b = await mk(2);
    expect((await dataOf(a.id)).explanation).toHaveProperty("script");

    // DTO qat'iy: ortiqcha maydon baribir rad etiladi (whitelist o'chirilmagan).
    const bad = await http().patch(`/admin/ai-imports/questions/${a.id}`).set(admin).send({ explanation: withScript("x") }).expect(400);
    expect(JSON.stringify(bad.body)).toContain("explanation.property script should not exist");

    // Variantlar: o'chirish + qo'shish + javobni almashtirish — izoh yuborilmaydi, 200.
    const da = await dataOf(a.id);
    await http()
      .put(`/admin/ai-imports/questions/${a.id}/options`)
      .set(admin)
      .send({ options: [keep(da, 1), keep(da, 0), { from: null, text: { latn: "Mototsikl", cyrl: "", ru: "Мотоцикл" }, lang: "latn" }], correctIndex: 2 })
      .expect(200);
    expect((await dataOf(a.id)).explanationStale).toBe(true);
    // "Izoh to'g'ri".
    await http().patch(`/admin/ai-imports/questions/${a.id}`).set(admin).send({ confirmExplanation: true }).expect(200);
    expect((await dataOf(a.id)).explanationStale).toBe(false);
    // "Saqlash": frontend endi faqat cyrl/latn/ru yuboradi — izoh uch tilda saqlanadi, `script` yo'qoladi.
    const explanation = { latn: "Mototsikl o'ngdan keladi.", cyrl: latinToCyrillic("Mototsikl o'ngdan keladi."), ru: "Мотоцикл приближается справа." };
    await http()
      .patch(`/admin/ai-imports/questions/${a.id}`)
      .set(admin)
      .send({ text: { ...T("Izoh script sinovi 1: kim birinchi o'tadi?"), ru: "Кто первым?" }, keywords: { question: null, answer: null }, explanation })
      .expect(200);
    const after = await dataOf(a.id);
    expect(after.explanation).toEqual(explanation);
    expect(after.explanationStale).toBe(false);

    // "Fayldagi javoblarni tasdiqlash" (b — admin tegmagan, fayl javobi) va "Tasdiqlash" (a).
    await http().post(`/admin/ai-imports/${batchId}/tests/${t.id}/approve-file-answers`).set(admin).expect(200);
    expect((await prisma.importQuestion.findUniqueOrThrow({ where: { id: b.id } })).approved).toBe(true);
    await http().post(`/admin/ai-imports/questions/${a.id}/approve`).set(admin).send({ approved: true }).expect(204);

    // "Tasdiqlash va chiqarish": izoh uch tilda saytga tushadi; eski `script`li izoh ham muammosiz.
    const pub = await http().post(`/admin/ai-imports/${batchId}/tests/${t.id}/publish`).set(admin).expect(200);
    const [qa, qb] = await prisma.question.findMany({ where: { topicId: pub.body.topicId }, orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } });
    expect(qa).toMatchObject({ explanationLatn: explanation.latn, explanation: explanation.cyrl, explanationRu: explanation.ru, explanationApproved: true });
    expect(qa.options.map((o) => o.textLatn)).toEqual(["Yengil avtomobil", "Tramvay", "Mototsikl"]);
    expect(qa.options[2].isCorrect).toBe(true);
    expect(qb).toMatchObject({ explanationLatn: "Fayldagi izoh: tramvay ustun.", explanation: latinToCyrillic("Fayldagi izoh: tramvay ustun.") });
  });
});

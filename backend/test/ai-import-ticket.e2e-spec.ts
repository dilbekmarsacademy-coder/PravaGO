import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module";
import { AiService } from "../src/ai/ai.service";
import { NO_QUESTIONS_MESSAGE } from "../src/ai-import/parse/screens";
import { PrismaService } from "../src/prisma/prisma.service";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";
import { makeDocx, makeImage, ticketDocx } from "./helpers/import-fixtures";

// Bilet formati (a) b) c) ✓ va "To‘g‘ri javob:") butun oqimda; savol topilmasa — aniq holat, pullik AI'siz.
const ADMIN = "e2e-aiticket";
const PASSWORD = "Ai-Ticket-Admin-31";
const GROUP = "E2E-bilet formati";

let app: INestApplication;
let prisma: PrismaService;
let admin: Record<string, string>;
let create: ReturnType<typeof vi.fn>;
/** Ekran rasmi so'roviga AI "bu savol emas, faqat rasm" deb javob beradi (productiondagi holat). */
let screensArePictures = false;

function http() {
  return request(app.getHttpServer());
}

function systemsCalled(): string[] {
  return create.mock.calls.map((c) => (c[0] as { system: { text: string }[] }).system[0].text);
}

function mockReply(body: { system: { text: string }[]; messages: { content: { type: string; text?: string }[] }[] }) {
  const system = body.system[0].text;
  const lastText = [...body.messages[0].content].reverse().find((b) => b.type === "text")?.text ?? "";
  let out: unknown;
  if (system.includes("You classify files")) {
    out = { kind: "questions_full", topics: [], questionCount: 0, script: "latn", language: "uz", reason: null };
  } else if (system.includes("You read screenshots")) {
    out = screensArePictures
      ? { isQuestion: false, number: null, ticket: null, question: "", options: [], correctIndex: null, picture: null, problems: ["faqat rasm"] }
      : { isQuestion: true, number: 1, ticket: 1, question: "Savol?", options: ["Bir", "Ikki"], correctIndex: 0, picture: null, problems: [] };
  } else if (system.includes("checking driving-licence exam questions")) {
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
  } else if (system.includes("compare pairs")) {
    out = { pairs: (JSON.parse(lastText) as { id: string }[]).map((p) => ({ id: p.id, same: true })) };
  } else if (system.includes("Find ONLY overlays")) out = { boxes: [] };
  else if (system.includes("AFTER watermark removal")) out = { residue: false, smudge: false, note: null };
  else throw new Error(`kutilmagan AI so'rovi: ${system.slice(0, 60)}`);
  return { model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(out) }], usage: { input_tokens: 900, output_tokens: 150, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
}

async function stepUntil(batchId: string, done: (status: string) => boolean, max = 120) {
  let last: { status: string; stats: Record<string, unknown> } = { status: "", stats: {} };
  for (let i = 0; i < max; i++) {
    last = (await http().post(`/admin/ai-imports/${batchId}/step`).set(admin).expect(200)).body;
    if (done(last.status)) return last;
  }
  throw new Error(`Qadamlar tugamadi: ${JSON.stringify(last)}`);
}

async function upload(name: string, docx: Buffer): Promise<string> {
  const created = (await http().post("/admin/ai-imports").set(admin).send({ newGroupName: GROUP, removeWatermarks: false, files: [{ name, size: docx.length }] }).expect(201)).body;
  await http().post(`/admin/ai-imports/${created.batchId}/files/${created.uploads[0].fileId}/upload`).set(admin).attach("file", docx, name).expect(204);
  return created.batchId;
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
  await createTestAdmin(prisma, ADMIN, PASSWORD);
  admin = await adminHeaders(app, ADMIN, PASSWORD, "10.64.0.1");
  create = vi.fn(async (body) => mockReply(body));
  (app.get(AiService) as unknown as { client: unknown }).client = { beta: { messages: { create } } };
});

afterAll(async () => {
  await prisma.importBatch.deleteMany({ where: { group: { name: GROUP } } });
  await prisma.topic.deleteMany({ where: { group: { name: GROUP } } });
  await prisma.testGroup.deleteMany({ where: { name: GROUP } });
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  delete process.env.ANTHROPIC_API_KEY;
  (app.get(AiService) as unknown as { client: unknown }).client = null;
  await app.close();
});

describe("Bilet formati (a) b) c) ✓) va 'savol topilmadi' holati", () => {
  it("20 savollik bilet, 12 rasm: ekran rasmi emas, 20 savol to'g'ri javoblari bilan tekshiruvga chiqadi", async () => {
    create.mockClear();
    const { qs, docx } = await ticketDocx(20);
    const batchId = await upload("Haydovchilik_biletlari.docx", docx);
    const ready = await stepUntil(batchId, (s) => s === "ready");
    expect((ready.stats.estimate as { questions: number }).questions).toBe(20);
    await http().post(`/admin/ai-imports/${batchId}/start`).set(admin).expect(200);
    const done = await stepUntil(batchId, (s) => s === "review" || s === "partial_error" || s === "no_questions");
    expect(done.status).toBe("review");

    const detail = (await http().get(`/admin/ai-imports/${batchId}`).set(admin).expect(200)).body;
    expect(detail.files[0].kind).not.toBe("screenshots");
    expect(detail.tests).toHaveLength(1);
    expect(detail.tests[0].questionCount).toBe(20);
    // Ekran rasmlari AI bilan o'qilmaydi.
    expect(systemsCalled().filter((s) => s.includes("You read screenshots"))).toHaveLength(0);

    const items = (await http().get(`/admin/ai-imports/${batchId}/tests/${detail.tests[0].id}/questions`).set(admin).expect(200)).body.items as {
      data: { text: { latn: string }; options: { latn: string }[]; correctIndex: number | null };
      image: unknown;
    }[];
    expect(items).toHaveLength(20);
    for (const q of qs) {
      const item = items.find((it) => it.data.text.latn === q.text);
      expect(item, q.text).toBeTruthy();
      expect(item!.data.options.map((o) => o.latn)).toEqual(q.options);
      expect(item!.data.correctIndex).toBe(q.correct);
      expect(Boolean(item!.image)).toBe(q.image);
    }
  });

  it("variantlar tanilmagan fayl: 'savol topilmadi' holati, AI chaqirilmaydi, boshlab bo'lmaydi", async () => {
    create.mockClear();
    const images: Record<string, Buffer> = {};
    const paras: Parameters<typeof makeDocx>[0] = ["1-bilet"];
    for (let n = 1; n <= 12; n++) {
      images[`image${n}.png`] = await makeImage({ width: 400, height: 240, seed: n + 40 });
      paras.push(`${n}. Savol ${n} matni?`, { image: `image${n}.png` }, "~ Birinchi javob  ✓", "~ Ikkinchi javob", "To‘g‘ri javob: Birinchi javob");
    }
    const batchId = await upload("noma'lum-format.docx", await makeDocx(paras, images));
    const res = await stepUntil(batchId, (s) => s !== "uploading");
    expect(res.status).toBe("no_questions");
    const detail = (await http().get(`/admin/ai-imports/${batchId}`).set(admin).expect(200)).body;
    expect(detail.error).toBe(NO_QUESTIONS_MESSAGE);
    expect(detail.files[0]).toMatchObject({ status: "error", error: NO_QUESTIONS_MESSAGE });
    expect(create).not.toHaveBeenCalled();
    await http().post(`/admin/ai-imports/${batchId}/start`).set(admin).expect(400);
  });

  it("jarayon oxirida 0 savol (ekranlarda savol yo'q): jimgina 'review' emas — 'no_questions' va xabar", async () => {
    create.mockClear();
    screensArePictures = true;
    try {
      const images: Record<string, Buffer> = {};
      for (let i = 1; i <= 3; i++) images[`image${i}.png`] = await makeImage({ width: 1000, height: 400, seed: i + 60 });
      const docx = await makeDocx(["7. bilet", { image: "image1.png" }, "1.to'xtash", { image: "image2.png" }, "2.A va B", { image: "image3.png" }, "3.chapga"], images);
      const batchId = await upload("7-bilet.docx", docx);
      await stepUntil(batchId, (s) => s === "ready");
      await http().post(`/admin/ai-imports/${batchId}/start`).set(admin).expect(200);
      const done = await stepUntil(batchId, (s) => s !== "processing");
      expect(done.status).toBe("no_questions");
      const detail = (await http().get(`/admin/ai-imports/${batchId}`).set(admin).expect(200)).body;
      expect(detail.error).toBe(NO_QUESTIONS_MESSAGE);
      expect(detail.tests).toHaveLength(0);
      expect(systemsCalled().filter((s) => s.includes("You read screenshots"))).toHaveLength(3);
    } finally {
      screensArePictures = false;
    }
  });
});

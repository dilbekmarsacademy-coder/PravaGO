import "reflect-metadata";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService, hashToken } from "../src/auth/auth.service";
import { latinToCyrillic } from "../src/common/translit";
import { withActiveOptions } from "../src/prisma/active-options.extension";
import { PrismaService } from "../src/prisma/prisma.service";
import { adminHeaders, configureAdminEnv, createTestAdmin, proxyHeaders } from "./helpers/admin";

// Chiqarilgan biletlarni ko'rib chiqish: variantlar (yumshoq o'chirish — arxiv), to'g'ri javob,
// uch til, izoh holati, javob kalit so'zi, audit, bekor qilish va o'quvchi tomonida arxiv filtri.
const ADMIN = "e2e-ticket";
const PASSWORD = "Ticket-Review-Admin-73";
const GROUP = "E2E-Biletlar (ko'rib chiqish)";
const COURSE_SLUG = "day7-topic93";

let app: INestApplication;
let prisma: PrismaService;
let admin: Record<string, string>;
let groupId: string;
let seq = 0;

const http = () => request(app.getHttpServer());
const T = (latn: string, ru: string) => ({ latn, cyrl: latinToCyrillic(latn), ru });

type TicketQ = {
  id: string;
  order: number;
  options: { id: string; text: { latn: string; cyrl: string; ru: string }; isCorrect: boolean }[];
  correctIndex: number | null;
  explanationApproved: boolean;
  explanationHidden: boolean;
  ruMissing: boolean;
  ruNeedsReview: boolean;
  answerKeywordMissing: boolean;
  lastEdit: { action: string; adminName: string | null } | null;
  canUndo: boolean;
};

async function newUser(): Promise<{ auth: { Authorization: string }; userId: string }> {
  const { token } = await app.get(AuthService).createAnonymousSession();
  const session = await prisma.session.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
  return { auth: { Authorization: `Bearer ${token}` }, userId: session.userId };
}

/** Bilet (to'plam testi) yoki kurs mavzusi + bitta savol: 4 variant, F2 to'g'ri, kalit so'z, tasdiqlangan izoh. */
async function makeTicket(kind: "collection" | "course" = "collection") {
  seq += 1;
  const slug = kind === "collection" ? `new-e2e-ticket-${Date.now()}-${seq}` : COURSE_SLUG;
  const topic = await prisma.topic.create({
    data: { slug, title: `E2E bilet ${seq}`, kind, published: true, ...(kind === "collection" ? { groupId, sortOrder: seq } : {}) },
  });
  const opts = [T("Tramvay", "Трамвай"), T("Yengil avtomobil", "Легковой автомобиль"), T("Yuk avtomobili", "Грузовик"), T("Avtobus", "Автобус")];
  const q = await prisma.question.create({
    data: {
      topicId: topic.id,
      order: 1,
      text: latinToCyrillic("Chorrahada kim birinchi o'tadi?"),
      textLatn: "Chorrahada kim birinchi o'tadi?",
      textRu: "Кто проезжает первым?",
      keyword: "YENGIL",
      keywordRu: "ЛЕГКОВОЙ",
      explanation: latinToCyrillic("Yengil avtomobil o'ng tomondan keladi."),
      explanationLatn: "Yengil avtomobil o'ng tomondan keladi.",
      explanationRu: "Легковой подъезжает справа.",
      explanationApproved: true,
      options: { create: opts.map((t, i) => ({ order: i + 1, text: t.cyrl, textLatn: t.latn, textRu: t.ru, isCorrect: i === 1 })) },
      keywords: {
        create: {
          questionText: "CHORRAHADA",
          questionTextCyrl: "ЧОРРАҲАДА",
          answerText: "YENGIL",
          answerTextCyrl: "ЕНГИЛ",
          answerTextRu: "ЛЕГКОВОЙ",
          highlights: { question: { uz: [0, 10] }, answer: { uz: [0, 6] } },
          source: "html",
        },
      },
    },
    include: { options: { orderBy: { order: "asc" } } },
  });
  return { topic, q };
}

async function ticketQ(topicId: string, qid: string): Promise<TicketQ> {
  const res = await http().get(`/admin/tickets/${topicId}`).set(admin).expect(200);
  return (res.body.items as TicketQ[]).find((x) => x.id === qid)!;
}

/** Joriy variantlarni o'zgartirmasdan qaytaradi (from = indeks). */
const keepAll = (q: TicketQ) => q.options.map((o, i) => ({ from: i, text: o.text }));

function put(topicId: string, q: TicketQ, body: Record<string, unknown>) {
  return http()
    .put(`/admin/tickets/${topicId}/questions/${q.id}/options`)
    .set(admin)
    .send({ expectedOptionIds: q.options.map((o) => o.id), ...body });
}

beforeAll(async () => {
  process.env.PAYMENT_ENFORCED = "false";
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await prisma.topic.deleteMany({ where: { OR: [{ group: { name: GROUP } }, { slug: COURSE_SLUG }] } });
  await prisma.testGroup.deleteMany({ where: { name: GROUP } });
  await createTestAdmin(prisma, ADMIN, PASSWORD);
  admin = await adminHeaders(app, ADMIN, PASSWORD, "10.73.0.1");
  groupId = (await prisma.testGroup.create({ data: { name: GROUP } })).id;
});

afterAll(async () => {
  await prisma.topic.deleteMany({ where: { OR: [{ group: { name: GROUP } }, { slug: COURSE_SLUG }] } });
  await prisma.testGroup.deleteMany({ where: { name: GROUP } });
  await prisma.auditLog.deleteMany({ where: { admin: { login: ADMIN } } });
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  await app.close();
});

describe("Chiqarilgan biletlar: variantlarni ko'rib chiqish", () => {
  it("ruxsatsiz: o'quvchi sessiyasi, proxy'siz va admin sessiyasiz so'rov rad etiladi", async () => {
    const { topic, q } = await makeTicket();
    const user = await newUser();
    const body = { options: [{ from: 0, text: T("Tramvay", "Трамвай") }, { from: 1, text: T("Yengil avtomobil", "Легковой автомобиль") }], expectedOptionIds: q.options.map((o) => o.id) };
    await http().get(`/admin/tickets/${topic.id}`).set(user.auth).expect(403);
    await http().put(`/admin/tickets/${topic.id}/questions/${q.id}/options`).set(user.auth).send(body).expect(403);
    await http().put(`/admin/tickets/${topic.id}/questions/${q.id}/options`).send(body).expect(403);
    await http().put(`/admin/tickets/${topic.id}/questions/${q.id}/options`).set(proxyHeaders("10.73.0.2")).send(body).expect(401);
    expect(await prisma.option.count({ where: { questionId: q.id } })).toBe(4);
  });

  it("biletni ochish: hamma savollar, variantlar, to'g'ri javob va izoh", async () => {
    const { topic, q } = await makeTicket();
    const res = await http().get(`/admin/tickets/${topic.id}`).set(admin).expect(200);
    expect(res.body.ticket).toMatchObject({ id: topic.id, published: true, groupName: GROUP });
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ id: q.id, correctIndex: 1, explanationApproved: true, explanationHidden: false, ruMissing: false, answerKeywordMissing: false, canUndo: false });
    expect(res.body.items[0].options).toHaveLength(4);
    // Kurs mavzusi bilet emas.
    const course = await makeTicket("course");
    await http().get(`/admin/tickets/${course.topic.id}`).set(admin).expect(404);
    await prisma.topic.delete({ where: { id: course.topic.id } });
  });

  it("validatsiya: kamida 2 variant, bo'sh matn yo'q, 6 dan ko'p emas, savol shu biletniki, eskirgan ko'rinish — 409", async () => {
    const { topic, q } = await makeTicket();
    const other = await makeTicket();
    const tq = await ticketQ(topic.id, q.id);
    await put(topic.id, tq, { options: [{ from: 1, text: tq.options[1].text }] }).expect(400);
    await put(topic.id, tq, { options: [{ from: 1, text: tq.options[1].text }, { from: null, text: { latn: "  ", cyrl: "", ru: "" } }] }).expect(400);
    const seven = Array.from({ length: 7 }, (_, i) => ({ from: null, text: T(`Variant ${i}`, "") }));
    await put(topic.id, tq, { options: seven }).expect(400);
    await put(topic.id, tq, { options: [{ from: 1, text: tq.options[1].text }, { from: 2, text: { ...tq.options[1].text } }] }).expect(400);
    // Boshqa biletning savoli shu bilet manzili orqali — 404.
    await http()
      .put(`/admin/tickets/${topic.id}/questions/${other.q.id}/options`)
      .set(admin)
      .send({ options: keepAll(tq).slice(0, 2), expectedOptionIds: other.q.options.map((o) => o.id) })
      .expect(404);
    await http().put(`/admin/tickets/${topic.id}/questions/${q.id}/options`).set(admin).send({ options: keepAll(tq).slice(0, 2), expectedOptionIds: [] }).expect(409);
    // To'g'ri javob o'chirilib, yangisi tanlanmasa — chiqarilgan savol javobsiz qolmaydi.
    await put(topic.id, tq, { options: [{ from: 0, text: tq.options[0].text }, { from: 2, text: tq.options[2].text }] }).expect(400);
    expect(await prisma.option.count({ where: { questionId: q.id } })).toBe(4);
    expect(await prisma.auditLog.count({ where: { entityType: "question", entityId: q.id } })).toBe(0);
  });

  it("bir nechta variantni o'chirish (arxiv): id va matn saqlanadi, eski AnswerLog/urinish/arxiv o'zgarmaydi", async () => {
    const { topic, q } = await makeTicket();
    const user = await newUser();
    // O'quvchi ILGARI javob bergan: F1 (xato) — AnswerLog, test urinishi va haftalik arxiv.
    await http().post(`/questions/${q.id}/check-answer`).set(user.auth).send({ optionId: q.options[0].id }).expect(200);
    await prisma.topicTestAttempt.create({ data: { userId: user.userId, topicId: topic.id, correct: 0, total: 1, percent: 0 } });
    await prisma.weeklyResultArchive.create({ data: { userId: user.userId, kind: "answer", sourceId: `e2e-${q.id}`, weekKey: "e2e-week", data: { questionId: q.id, correct: false }, sourceCreatedAt: new Date() } });
    const logsBefore = await prisma.answerLog.findMany({ where: { questionId: q.id }, orderBy: { createdAt: "asc" } });
    expect(logsBefore).toHaveLength(1);

    const tq = await ticketQ(topic.id, q.id);
    const res = await put(topic.id, tq, { options: [{ from: 1, text: tq.options[1].text }, { from: 3, text: tq.options[3].text }] }).expect(200);
    expect(res.body.options.map((o: { id: string }) => o.id)).toEqual([q.options[1].id, q.options[3].id]);
    expect(res.body.correctIndex).toBe(0);

    // Arxivlangan variantlar bazada: id, matn joyida; isCorrect=false, archivedAt/archivedById bor.
    const archived = await prisma.option.findMany({ where: { questionId: q.id, archivedAt: { not: null } }, orderBy: { order: "desc" } });
    expect(archived.map((o) => o.id).sort()).toEqual([q.options[0].id, q.options[2].id].sort());
    expect(archived.every((o) => o.archivedById && !o.isCorrect && o.order < 0 && o.textLatn)).toBe(true);

    // Eski natijalar o'zgarmaydi (qayta hisoblanmaydi).
    expect(await prisma.answerLog.findMany({ where: { questionId: q.id }, orderBy: { createdAt: "asc" } })).toEqual(logsBefore);
    expect(await prisma.topicTestAttempt.findFirst({ where: { userId: user.userId, topicId: topic.id } })).toMatchObject({ correct: 0, total: 1, percent: 0 });
    expect((await prisma.weeklyResultArchive.findFirstOrThrow({ where: { sourceId: `e2e-${q.id}` } })).data).toEqual({ questionId: q.id, correct: false });
    // Javob o'zgarmadi (F2 o'sha) — izoh va kalit so'z joyida, lekin variantlar o'zgargani uchun izoh tekshirilmagan.
    expect(res.body.explanationHidden).toBe(true);
    expect(res.body.answerKeywordMissing).toBe(false);
  });

  it("to'g'ri javobni almashtirish: eski natijalar o'zgarmaydi, yangi javob yangi to'g'ri bo'yicha; javob kalit so'zi tozalanadi, izoh yashiriladi", async () => {
    const { topic, q } = await makeTicket();
    const user = await newUser();
    const before = await http().post(`/questions/${q.id}/check-answer`).set(user.auth).send({ optionId: q.options[1].id }).expect(200);
    expect(before.body.correct).toBe(true);
    expect(before.body.explanation).not.toBeNull();

    const tq = await ticketQ(topic.id, q.id);
    const res = await put(topic.id, tq, { options: keepAll(tq), correctIndex: 2 }).expect(200);
    expect(res.body).toMatchObject({ correctIndex: 2, explanationHidden: true, answerKeywordMissing: true });

    // Ilgari saqlangan "to'g'ri" natija o'zgarmagan.
    const log = await prisma.answerLog.findFirstOrThrow({ where: { questionId: q.id, userId: user.userId } });
    expect(log.correct).toBe(true);
    // Yangi javoblar: eski to'g'ri endi xato, yangi to'g'ri — to'g'ri; izoh o'quvchiga chiqmaydi.
    const oldNow = await http().post(`/questions/${q.id}/check-answer`).set(user.auth).send({ optionId: q.options[1].id }).expect(200);
    expect(oldNow.body).toMatchObject({ correct: false, correctOptionId: q.options[2].id, explanation: null });
    expect((await http().post(`/questions/${q.id}/check-answer`).set(user.auth).send({ optionId: q.options[2].id }).expect(200)).body.correct).toBe(true);

    // Javob kalit so'zi tozalandi, savol kalit so'zi saqlandi; "Kalit so'zlar yetishmaydi" ro'yxatida.
    const kw = await prisma.questionKeyword.findUniqueOrThrow({ where: { questionId: q.id } });
    expect(kw).toMatchObject({ questionText: "CHORRAHADA", questionTextCyrl: "ЧОРРАҲАДА", answerText: null, answerTextCyrl: null, answerTextRu: null, needsReview: true });
    expect(kw.highlights).toEqual({ question: { uz: [0, 10] } });
    expect((await prisma.question.findUniqueOrThrow({ where: { id: q.id } })).keyword).toBe("");
    const missing = await http().get("/admin/content/keywords/missing").set(admin).expect(200);
    expect((missing.body.items as { id: string; missing: string[] }[]).find((i) => i.id === q.id)?.missing).toContain("javob kaliti (lotin)");

    // "Izoh to'g'ri" — izoh yana ko'rinadi.
    const confirmed = await http().post(`/admin/tickets/${topic.id}/questions/${q.id}/confirm-explanation`).set(admin).expect(200);
    expect(confirmed.body).toMatchObject({ explanationApproved: true, explanationHidden: false });
    expect((await http().post(`/questions/${q.id}/check-answer`).set(user.auth).send({ optionId: q.options[2].id }).expect(200)).body.explanation).not.toBeNull();
  });

  it("variant qo'shish va tahrirlash, tartib: uch til sinxron (lotin↔kirill), ruscha o'zgarmasa — 'ruscha yo'q'", async () => {
    const { topic, q } = await makeTicket();
    const tq = await ticketQ(topic.id, q.id);
    const res = await put(topic.id, tq, {
      options: [
        { from: 1, text: tq.options[1].text },
        { from: 0, text: { ...tq.options[0].text, latn: "Tramvay (relsli)" }, lang: "latn" },
        { from: 2, text: { latn: "", cyrl: "Юк машинаси", ru: "Грузовая машина" }, lang: "cyrl" },
        { from: 3, text: tq.options[3].text },
        { from: null, text: { latn: "Mototsikl", cyrl: "", ru: "" }, lang: "latn" },
      ],
    }).expect(200);
    const o = res.body.options as TicketQ["options"];
    expect(o.map((x) => x.text.latn)).toEqual(["Yengil avtomobil", "Tramvay (relsli)", "Yuk mashinasi", "Avtobus", "Mototsikl"]);
    expect(o[1].text.cyrl).toBe(latinToCyrillic("Tramvay (relsli)"));
    // O'zbekcha o'zgardi, ruschasi o'zgarmadi — eski ruscha olib tashlanadi.
    expect(o[1].text.ru).toBe("");
    expect(o[2].text).toEqual({ latn: "Yuk mashinasi", cyrl: "Юк машинаси", ru: "Грузовая машина" });
    expect(o[4].text.cyrl).toBe(latinToCyrillic("Mototsikl"));
    expect(res.body).toMatchObject({ correctIndex: 0, ruMissing: true, ruNeedsReview: true });
    expect(o[0].id).toBe(q.options[1].id);
    // Javob (F2 "Yengil avtomobil") o'zgarmadi — javob kalit so'zi saqlanadi.
    expect(res.body.answerKeywordMissing).toBe(false);
    // 6 tagacha qo'shish mumkin, 7 — yo'q.
    const tq2 = await ticketQ(topic.id, q.id);
    await put(topic.id, tq2, { options: [...keepAll(tq2), { from: null, text: T("Velosiped", "Велосипед") }] }).expect(200);
    const tq3 = await ticketQ(topic.id, q.id);
    await put(topic.id, tq3, { options: [...keepAll(tq3), { from: null, text: T("Traktor", "Трактор") }] }).expect(400);
  });

  it("audit jurnali va 'oxirgi tahrir'; bekor qilish auditdagi holatdan, faqat savol o'zgarmagan bo'lsa", async () => {
    const { topic, q } = await makeTicket();
    const tq = await ticketQ(topic.id, q.id);
    await put(topic.id, tq, { options: [{ from: 1, text: tq.options[1].text }, { from: 2, text: tq.options[2].text }, { from: null, text: T("Mototsikl", "Мотоцикл") }], correctIndex: 1 }).expect(200);

    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityType: "question", entityId: q.id, action: "ticket.options_edited" }, include: { admin: true } });
    expect(log.admin?.login).toBe(ADMIN);
    expect(log.before).toMatchObject({ ticket: { id: topic.id, slug: topic.slug }, question: { id: q.id, order: 1 }, options: ["Tramvay", "Yengil avtomobil", "Yuk avtomobili", "Avtobus"], correct: "Yengil avtomobil" });
    expect(log.after).toMatchObject({ options: ["Yengil avtomobil", "Yuk avtomobili", "Mototsikl"], correct: "Yuk avtomobili", removed: ["Tramvay", "Avtobus"], added: 1, answerChanged: true, keywordCleared: true, explanationHidden: true });

    const edited = await ticketQ(topic.id, q.id);
    expect(edited.lastEdit).toMatchObject({ action: "ticket.options_edited", adminName: expect.any(String) });
    expect(edited.canUndo).toBe(true);

    const undone = await http().post(`/admin/tickets/${topic.id}/questions/${q.id}/undo`).set(admin).expect(200);
    expect(undone.body.options.map((o: { id: string }) => o.id)).toEqual(q.options.map((o) => o.id));
    expect(undone.body).toMatchObject({ correctIndex: 1, explanationApproved: true, answerKeywordMissing: false, canUndo: false, lastEdit: { action: "ticket.options_undone" } });
    expect(await prisma.questionKeyword.findUniqueOrThrow({ where: { questionId: q.id } })).toMatchObject({ answerText: "YENGIL", answerTextRu: "ЛЕГКОВОЙ", highlights: { question: { uz: [0, 10] }, answer: { uz: [0, 6] } } });
    expect((await prisma.question.findUniqueOrThrow({ where: { id: q.id } })).keyword).toBe("YENGIL");
    // Tahrirda qo'shilgan "Mototsikl" arxivga tushdi (o'chirilmadi).
    expect(await prisma.option.count({ where: { questionId: q.id, archivedAt: { not: null }, textLatn: "Mototsikl" } })).toBe(1);
    // Ikkinchi marta — bekor qilinadigan tahrir yo'q.
    await http().post(`/admin/tickets/${topic.id}/questions/${q.id}/undo`).set(admin).expect(409);
    expect(await prisma.auditLog.count({ where: { entityId: q.id, action: "ticket.options_undone" } })).toBe(1);

    // Tahrirdan keyin savol boshqa amal bilan o'zgarsa (izoh tasdiqlandi) — bekor qilib bo'lmaydi.
    const tq2 = await ticketQ(topic.id, q.id);
    await put(topic.id, tq2, { options: keepAll(tq2), correctIndex: 0 }).expect(200);
    await http().post(`/admin/tickets/${topic.id}/questions/${q.id}/confirm-explanation`).set(admin).expect(200);
    expect((await ticketQ(topic.id, q.id)).canUndo).toBe(false);
    await http().post(`/admin/tickets/${topic.id}/questions/${q.id}/undo`).set(admin).expect(409);
    // Bazada o'zgarish (masalan, boshqa yo'l bilan variant matni) — snapshot mos emas, 409.
    const tq3 = await ticketQ(topic.id, q.id);
    await put(topic.id, tq3, { options: keepAll(tq3), correctIndex: 1 }).expect(200);
    await prisma.option.update({ where: { id: tq3.options[0].id }, data: { textRu: "Изменено вручную" } });
    await http().post(`/admin/tickets/${topic.id}/questions/${q.id}/undo`).set(admin).expect(409);
  });

  it("kesh: tahrirdan keyin o'quvchi darhol yangi variantlarni ko'radi (no-store, server keshi yo'q)", async () => {
    const { topic, q } = await makeTicket();
    const user = await newUser();
    const first = await http().get(`/topics/${topic.slug}/questions`).set(user.auth).expect(200);
    expect(first.body[0].options).toHaveLength(4);
    expect(first.headers["cache-control"]).toBe("no-store");
    const tq = await ticketQ(topic.id, q.id);
    await put(topic.id, tq, { options: [{ from: 1, text: tq.options[1].text }, { from: 2, text: { ...tq.options[2].text, latn: "Yuk mashinasi" }, lang: "latn" }] }).expect(200);
    const second = await http().get(`/topics/${topic.slug}/questions`).set(user.auth).expect(200);
    expect(second.headers["cache-control"]).toBe("no-store");
    expect(second.body[0].options.map((o: { text: { uz?: string } }) => o.text.uz)).toEqual(["Yengil avtomobil", "Yuk mashinasi"]);
    // Ro'yxatlarda to'g'ri javob va kalit so'z baribir chiqmaydi.
    expect(JSON.stringify(second.body)).not.toMatch(/isCorrect|correctOptionId|archivedAt|keyword/i);
  });

  it("arxivlangan variant hech bir o'quvchi endpointida qaytmaydi (bilet, kun testi, kalit so'zlar, saqlanganlar, random, yakuniy); ochiq testda bosilsa — 'xato', 400 emas", async () => {
    const bilet = await makeTicket();
    const course = await makeTicket("course");
    const user = await newUser();
    // Kurs mavzusida video → kalit so'zlar oqimi bu testga taalluqli emas.
    await prisma.topicKeywordsView.create({ data: { userId: user.userId, topicId: course.topic.id } });
    const archivedIds: string[] = [];
    // Ikkala savolda F1 (Tramvay) — admin arxivlaydi. Random va yakuniy urinishlar arxivdan OLDIN boshlangan.
    const random = await prisma.randomTestAttempt.create({
      data: { userId: user.userId, size: 20, total: 1, deadlineAt: new Date(Date.now() + 3600_000), answers: { create: [{ questionId: course.q.id, position: 0, optionOrder: course.q.options.map((o) => o.id) }] } },
    });
    const exam = await prisma.finalExamAttempt.create({
      data: {
        userId: user.userId,
        type: "Q20",
        expiresAt: new Date(Date.now() + 3600_000),
        totalQuestions: 1,
        questions: [{ questionId: course.q.id, topicId: course.topic.id, topicSlug: COURSE_SLUG, day: 7, locked: false, optionOrder: course.q.options.map((o) => o.id) }],
      },
    });
    await prisma.savedQuestion.createMany({ data: [{ userId: user.userId, questionId: bilet.q.id, topicId: bilet.topic.id }, { userId: user.userId, questionId: course.q.id, topicId: course.topic.id }] });

    // Kurs mavzusi savoli — mavjud "Savol tahrirlash" orqali (u ham endi arxivlaydi), bilet — yangi ekran orqali.
    const editable = (await http().get(`/admin/questions/${course.q.id}`).set(admin).expect(200)).body;
    await http()
      .put(`/admin/questions/${course.q.id}`)
      .set(admin)
      .send({
        text: editable.text,
        options: editable.options.slice(1).map((o: { id: string; text: unknown }) => ({ id: o.id, text: o.text })),
        correctIndex: 0,
        explanation: editable.explanation,
        keywords: { none: false, question: { uz: [[0, 10]] }, answer: { uz: [[0, 6]] } },
      })
      .expect(200);
    const tq = await ticketQ(bilet.topic.id, bilet.q.id);
    await put(bilet.topic.id, tq, { options: keepAll(tq).slice(1) }).expect(200);
    archivedIds.push(bilet.q.options[0].id, course.q.options[0].id);
    expect(await prisma.option.count({ where: { id: { in: archivedIds }, archivedAt: { not: null } } })).toBe(2);

    const responses = [
      await http().get(`/topics/${bilet.topic.slug}/questions`).set(user.auth).expect(200),
      await http().get(`/topics/${COURSE_SLUG}/questions`).set(user.auth).expect(200),
      await http().get(`/topics/${bilet.topic.slug}/keywords`).set(user.auth).expect(200),
      await http().get(`/topics/${COURSE_SLUG}/keywords`).set(user.auth).expect(200),
      await http().get("/saved").set(user.auth).expect(200),
      await http().get("/saved/practice").set(user.auth).expect(200),
      await http().get(`/random-tests/${random.id}/questions?from=0&count=25`).set(user.auth).expect(200),
      await http().get(`/final-exam/attempts/${exam.id}/questions`).set(user.auth).expect(200),
      // Admin ro'yxatlari ham (arxiv ko'rinishidan tashqari).
      await http().get(`/admin/tickets/${bilet.topic.id}`).set(admin).expect(200),
      await http().get(`/admin/collections/${bilet.topic.id}/questions`).set(admin).expect(200),
      await http().get(`/admin/questions/${course.q.id}`).set(admin).expect(200),
    ];
    for (const [i, res] of responses.entries()) {
      const body = JSON.stringify(res.body);
      for (const id of archivedIds) expect(body, `javob #${i}`).not.toContain(id);
      expect(body, `javob #${i}`).not.toContain("Трамвай");
    }
    // Sanity: javoblar haqiqatan savollarni o'z ichiga oladi.
    expect(JSON.stringify(responses[0].body)).toContain(bilet.q.options[1].id);
    expect(JSON.stringify(responses[6].body)).toContain(course.q.options[1].id);
    expect(JSON.stringify(responses[7].body)).toContain(course.q.options[1].id);

    // Ochiq test: arxivlangan variant bosildi — 400 emas, "xato".
    const check = await http().post(`/questions/${bilet.q.id}/check-answer`).set(user.auth).send({ optionId: bilet.q.options[0].id }).expect(200);
    expect(check.body).toMatchObject({ correct: false, correctOptionId: bilet.q.options[1].id });
    const rnd = await http().post(`/random-tests/${random.id}/answers`).set(user.auth).send({ position: 0, optionId: course.q.options[0].id }).expect(200);
    expect(rnd.body.review).toMatchObject({ correct: false, correctOptionId: course.q.options[1].id });
    const fin = await http().post(`/final-exam/attempts/${exam.id}/answers`).set(user.auth).send({ position: 0, optionId: course.q.options[0].id }).expect(200);
    expect(fin.body.feedback).toMatchObject({ correct: false, correctOptionId: course.q.options[1].id });
    // Boshqa savolning varianti baribir rad etiladi.
    await http().post(`/questions/${bilet.q.id}/check-answer`).set(user.auth).send({ optionId: course.q.options[1].id }).expect(400);
    // Mavzu testi natijasi (ball) ham arxivdagi variantni xato deb hisoblaydi.
    const att = await http().post(`/topics/${bilet.topic.slug}/attempts`).set(user.auth).send({ answers: [{ questionId: bilet.q.id, optionId: bilet.q.options[0].id }] }).expect(201);
    expect(att.body).toMatchObject({ correct: 0, total: 1 });

    await prisma.topic.delete({ where: { id: course.topic.id } });
  });
});

describe("Arxiv filtri qamrovi (markaziy)", () => {
  it("Prisma extension: Option o'qishlari, include/select/_count va munosabat filtrlari faqat faol variantlar", () => {
    expect(withActiveOptions("Option", "findMany", { where: { questionId: "q" } })).toEqual({ where: { questionId: "q", archivedAt: null } });
    expect(withActiveOptions("Option", "count", undefined)).toEqual({ where: { archivedAt: null } });
    expect(withActiveOptions("Option", "findFirst", { where: { id: "o", archivedAt: { not: null } } })).toEqual({ where: { id: "o", archivedAt: { not: null } } });
    // Yozish amallari (arxivlash/tiklash) filtrlanmaydi.
    expect(withActiveOptions("Option", "update", { where: { id: "o" }, data: { archivedAt: null } })).toEqual({ where: { id: "o" }, data: { archivedAt: null } });
    expect(withActiveOptions("Question", "findMany", { include: { options: { orderBy: { order: "asc" } }, topic: { select: { slug: true } } } })).toEqual({
      include: { options: { orderBy: { order: "asc" }, where: { archivedAt: null } }, topic: { select: { slug: true } } },
    });
    expect(withActiveOptions("Topic", "findUnique", { where: { slug: "s" }, select: { questions: { select: { id: true, options: true, _count: { select: { options: true } } } } } })).toEqual({
      where: { slug: "s" },
      select: { questions: { select: { id: true, options: { where: { archivedAt: null } }, _count: { select: { options: { where: { archivedAt: null } } } } } } },
    });
    expect(withActiveOptions("Question", "count", { where: { deletedAt: null, options: { some: { isCorrect: true } } } })).toEqual({ where: { deletedAt: null, options: { some: { isCorrect: true, archivedAt: null } } } });
    expect(withActiveOptions("RandomTestAnswer", "findUnique", { where: { id: "a" }, include: { question: { include: { options: true } } } })).toEqual({
      where: { id: "a" },
      include: { question: { include: { options: { where: { archivedAt: null } } } } },
    });
  });

  it("grep: kodda variantni qattiq o'chirish yo'q, Option'ni o'qiydigan raw SQL yo'q, PrismaService filtrni ulaydi", () => {
    const root = join(__dirname, "..", "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".ts")) files.push(p);
      }
    };
    walk(root);
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (/\.option\.(delete|deleteMany)\(/.test(src)) offenders.push(`${f}: option.delete`);
      if (/options:\s*\{\s*(deleteMany|delete)\b/.test(src)) offenders.push(`${f}: nested options delete`);
      if (/(queryRaw|executeRaw)[^`]*`[^`]*"Option"/.test(src)) offenders.push(`${f}: raw SQL Option`);
    }
    expect(offenders).toEqual([]);
    expect(readFileSync(join(root, "prisma", "prisma.service.ts"), "utf8")).toContain("$extends(activeOptionsExtension)");
  });
});

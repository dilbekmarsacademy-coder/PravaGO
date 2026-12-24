import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { computeCourseAccess } from "../access/access.service";
import { AuditService } from "../admin/audit.service";
import { recomputeLeaderboard } from "../community/leaderboard";
import type { AdminUser } from "../admin/admin-request";
import type { LocalizedTextDto } from "../common/localized-text";
import { initialOrder, isOrderLocked, shuffle } from "../common/option-order";
import { dedupeQuestions, mediaHashes } from "../common/published-questions";
import { OPTION_ORDER, STUDENT_QUESTION_WHERE, approvedExplanation, optionText, questionText } from "../common/question-content";
import { PUBLISHED_TICKET_WHERE, topicTitleText } from "../common/tickets";
import { PrismaService } from "../prisma/prisma.service";
import { MOCK_EXAM_SETTINGS_KEY, loadMockExamSettings, normalizeSettings, type MockExamSettings } from "./mock-exam.settings";

// "Imtihon topshirish" (v2): biletlar guruhidagi chiqarilgan savollardan tasodifiy,
// takrorsiz imtihon. Vaqt faqat serverda (startedAt, deadlineAt) — klient `remainingMs`
// bo'yicha sanaydi; vaqt o'tgach server urinishni o'zi yakunlaydi, kechikkan javob qabul
// qilinmaydi. Savol, variantlar, izoh va to'g'ri javob boshlanganda `snapshot`ga
// yoziladi — keyingi tahrir natijani buzmaydi. Imtihon davomida to'g'ri javob, izoh
// va kalit so'z API'dan qaytmaydi. Haftalik reset bu jadvallarga tegmaydi.

export type MockExamStatus = "in_progress" | "finished" | "expired";

/** Urinishdagi savol nusxasi (MockExamItem.snapshot). */
export interface MockExamSnapshot {
  text: LocalizedTextDto;
  imageUrl: string | null;
  imageSmallUrl?: string;
  imageWidth: number | null;
  imageHeight: number | null;
  /** Ko'rsatilgan tartibda. */
  options: { id: string; text: LocalizedTextDto }[];
  explanation: LocalizedTextDto | null;
  /** Qaysi biletdan (o'quvchiga ko'rinadigan nom, ichki slug emas). */
  source: LocalizedTextDto;
}

type AttemptRow = Prisma.MockExamAttemptGetPayload<{ include: { items: { select: { selectedOptionId: true }; orderBy: { position: "asc" } } } }>;

export interface MockExamSummaryDto {
  id: string;
  status: MockExamStatus;
  startedAt: Date;
  deadlineAt: Date;
  finishedAt: Date | null;
  total: number;
  minutes: number;
  passCorrect: number;
  answered: number;
  correct: number;
  wrong: number;
  unanswered: number;
  passed: boolean | null;
  durationSec: number;
}

export interface MockExamStateDto extends MockExamSummaryDto {
  remainingMs: number;
  /** Har savol: javob berilganmi (imtihon davomida to'g'ri/xato aytilmaydi). */
  items: { answered: boolean }[];
  /** Ekrandagi suv belgisi uchun (faqat o'z ma'lumoti). */
  watermark: { phone: string | null; id: string };
}

export interface MockExamQuestionDto {
  position: number;
  question: Omit<MockExamSnapshot, "explanation" | "source">;
  selectedOptionId: string | null;
}

export interface MockExamReviewItemDto {
  position: number;
  question: Omit<MockExamSnapshot, "explanation">;
  selectedOptionId: string | null;
  correctOptionId: string;
  result: "correct" | "wrong" | "unanswered";
  /** Faqat obunachilarga (obunasizda null). */
  explanation: LocalizedTextDto | null;
  /** Izoh bor, lekin obunasiz — yopiq ("obuna bilan ochiladi"). */
  explanationLocked: boolean;
}

function conflict(code: string, message: string, extra: Record<string, unknown> = {}): ConflictException {
  return new ConflictException({ statusCode: 409, code, message, ...extra });
}

const notFound = () => new NotFoundException({ statusCode: 404, code: "MOCK_EXAM_NOT_FOUND", message: "Imtihon topilmadi" });
const itemsInclude = { items: { select: { selectedOptionId: true }, orderBy: { position: "asc" } } } satisfies Prisma.MockExamAttemptInclude;

export function summary(a: Omit<AttemptRow, "items" | "userId" | "free">, now = new Date()): MockExamSummaryDto {
  const end = a.finishedAt ?? (now < a.deadlineAt ? now : a.deadlineAt);
  return {
    id: a.id,
    status: a.status as MockExamStatus,
    startedAt: a.startedAt,
    deadlineAt: a.deadlineAt,
    finishedAt: a.finishedAt,
    total: a.total,
    minutes: a.minutes,
    passCorrect: a.passCorrect,
    answered: a.answered,
    correct: a.status === "in_progress" ? 0 : a.correct,
    wrong: a.status === "in_progress" ? 0 : a.answered - a.correct,
    unanswered: a.total - a.answered,
    passed: a.passed,
    durationSec: Math.max(0, Math.min(a.minutes * 60, Math.round((end.getTime() - a.startedAt.getTime()) / 1000))),
  };
}

@Injectable()
export class MockExamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Vaqti o'tgan urinishlar — "expired": natija (to'g'ri javoblar, o'tdi/o'tmadi) shu yerda
   * hisoblanadi. Fon vazifasi yo'q — har o'qishda chaqiriladi (bitta UPDATE).
   */
  async expireOverdue(userId?: string): Promise<void> {
    const expired = await this.prisma.$queryRaw<{ userId: string }[]>`
      UPDATE "MockExamAttempt" a
      SET "status" = 'expired', "finishedAt" = a."deadlineAt",
          "correct" = (SELECT COUNT(*) FROM "MockExamItem" i WHERE i."attemptId" = a.id AND i.correct),
          "passed" = (SELECT COUNT(*) FROM "MockExamItem" i WHERE i."attemptId" = a.id AND i.correct) >= a."passCorrect"
      WHERE a."status" = 'in_progress' AND a."deadlineAt" < now() ${userId ? Prisma.sql`AND a."userId" = ${userId}` : Prisma.empty}
      RETURNING a."userId"`;
    // Bilimlar jangi yig'masi (haftalik reset tegmaydi).
    await recomputeLeaderboard(this.prisma, expired.map((r) => r.userId));
  }

  /** Imtihon faqat ro'yxatdan o'tganlarga; markazda kirish o'chirilgan bo'lsa — yopiq. */
  private async userAccess(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, registeredAt: true, type: true, centerAccess: true, paymentStatus: true, subscriptionUntil: true, subscriptionUnlimited: true },
    });
    if (!user?.registeredAt) throw new ForbiddenException({ statusCode: 403, code: "NOT_REGISTERED", message: "Avval ro'yxatdan o'ting" });
    if (user.type === "CENTER" && !user.centerAccess) {
      throw new ForbiddenException({ statusCode: 403, code: "CENTER_ACCESS_DISABLED", message: "Kursga kirish markaz tomonidan vaqtincha yopilgan" });
    }
    return { user, unlimited: computeCourseAccess(user) };
  }

  /** Savollar: biletlar guruhidagi chiqarilgan savollar, matni/variantlari bo'yicha takrorsiz. */
  private async pool(): Promise<{ id: string }[]> {
    const rows = await this.prisma.question.findMany({
      where: { ...STUDENT_QUESTION_WHERE, topic: PUBLISHED_TICKET_WHERE },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, text: true, imageUrl: true, options: { select: { text: true } } },
    });
    return dedupeQuestions(rows, await mediaHashes(this.prisma, rows.map((r) => r.imageUrl)));
  }

  private async load(userId: string, id: string): Promise<AttemptRow> {
    const attempt = await this.prisma.mockExamAttempt.findFirst({ where: { id, userId }, include: itemsInclude });
    // Begona urinish — mavjud emasdek (404).
    if (!attempt) throw notFound();
    if (attempt.status === "in_progress" && attempt.deadlineAt.getTime() < Date.now()) {
      await this.expireOverdue(userId);
      return this.load(userId, id);
    }
    return attempt;
  }

  private state(a: AttemptRow, phone: string | null): MockExamStateDto {
    const now = new Date();
    return {
      ...summary(a, now),
      remainingMs: a.status === "in_progress" ? Math.max(0, a.deadlineAt.getTime() - now.getTime()) : 0,
      items: a.items.map((r) => ({ answered: r.selectedOptionId !== null })),
      watermark: { phone, id: a.userId.slice(0, 8) },
    };
  }

  /** Imtihon sahifasi: shartlar, bepul urinish qoldig'i, faol urinish. */
  async overview(userId: string) {
    const { unlimited } = await this.userAccess(userId);
    await this.expireOverdue(userId);
    const [settings, used, active, available] = await Promise.all([
      loadMockExamSettings(this.prisma),
      this.prisma.mockExamAttempt.count({ where: { userId } }),
      this.prisma.mockExamAttempt.findFirst({ where: { userId, status: "in_progress" } }),
      this.pool().then((p) => p.length),
    ]);
    return {
      settings,
      available,
      unlimited,
      attemptsUsed: used,
      freeLeft: unlimited ? null : Math.max(0, settings.freeAttempts - used),
      active: active ? { ...summary(active), remainingMs: Math.max(0, active.deadlineAt.getTime() - Date.now()) } : null,
    };
  }

  async start(userId: string): Promise<MockExamStateDto> {
    const { user, unlimited } = await this.userAccess(userId);
    await this.expireOverdue(userId);
    const active = await this.prisma.mockExamAttempt.findFirst({ where: { userId, status: "in_progress" }, select: { id: true } });
    if (active) throw conflict("MOCK_EXAM_ACTIVE", "Tugallanmagan imtihon bor — uni davom ettiring", { attemptId: active.id });

    const settings = await loadMockExamSettings(this.prisma);
    if (!unlimited) {
      const used = await this.prisma.mockExamAttempt.count({ where: { userId } });
      if (used >= settings.freeAttempts) {
        throw new ForbiddenException({ statusCode: 403, code: "MOCK_EXAM_SUBSCRIPTION_REQUIRED", message: "Bepul urinish ishlatilgan — davom etish uchun obuna kerak" });
      }
    }
    const pool = await this.pool();
    if (pool.length < settings.questions) {
      // Urinish yaratilmaydi — bepul urinish sarflanmaydi.
      throw conflict("MOCK_EXAM_NOT_ENOUGH", "Imtihon uchun takrorsiz savollar yetarli emas", { available: pool.length, required: settings.questions });
    }
    const ids = shuffle(pool.map((q) => q.id)).slice(0, settings.questions);
    const questions = await this.prisma.question.findMany({
      where: { id: { in: ids } },
      include: { options: { orderBy: OPTION_ORDER }, topic: { select: { title: true, titleCyrl: true, titleRu: true, group: { select: { isTickets: true } } } } },
    });
    const byId = new Map(questions.map((q) => [q.id, q]));
    const items = ids.flatMap((questionId, position) => {
      const q = byId.get(questionId);
      const correct = q?.options.find((o) => o.isCorrect);
      if (!q || !correct) return [];
      const order = initialOrder(q.options.map((o) => o.id), isOrderLocked(q.options));
      const optionById = new Map(q.options.map((o) => [o.id, o]));
      const snapshot: MockExamSnapshot = {
        text: questionText(q),
        imageUrl: q.imageUrl,
        ...(q.imageSmallUrl ? { imageSmallUrl: q.imageSmallUrl } : {}),
        imageWidth: q.imageWidth,
        imageHeight: q.imageHeight,
        options: order.map((oid) => ({ id: oid, text: optionText(optionById.get(oid)!) })),
        explanation: approvedExplanation(q),
        source: topicTitleText(q.topic),
      };
      return [{ position, questionId, snapshot: snapshot as unknown as Prisma.InputJsonValue, correctOptionId: correct.id }];
    });

    const now = new Date();
    try {
      const attempt = await this.prisma.mockExamAttempt.create({
        data: {
          userId,
          startedAt: now,
          deadlineAt: new Date(now.getTime() + settings.minutes * 60_000),
          total: items.length,
          minutes: settings.minutes,
          passCorrect: Math.min(settings.passCorrect, items.length),
          free: !unlimited,
          items: { createMany: { data: items } },
        },
        include: itemsInclude,
      });
      return this.state(attempt, user.phone);
    } catch (err) {
      // Ikki marta bosish yoki ikkinchi qurilma: qisman unique indeks bitta faol urinishga ruxsat beradi.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const other = await this.prisma.mockExamAttempt.findFirst({ where: { userId, status: "in_progress" }, select: { id: true } });
        throw conflict("MOCK_EXAM_ACTIVE", "Tugallanmagan imtihon bor", { attemptId: other?.id });
      }
      throw err;
    }
  }

  async get(userId: string, id: string): Promise<MockExamStateDto> {
    const { user } = await this.userAccess(userId);
    return this.state(await this.load(userId, id), user.phone);
  }

  /** Savollar (nusxadan). To'g'ri javob, izoh, kalit so'z — yo'q. */
  async questions(userId: string, id: string): Promise<MockExamQuestionDto[]> {
    await this.userAccess(userId);
    await this.load(userId, id);
    const rows = await this.prisma.mockExamItem.findMany({ where: { attemptId: id }, orderBy: { position: "asc" } });
    return rows.map((r) => {
      const { explanation: _e, source: _s, ...question } = r.snapshot as unknown as MockExamSnapshot;
      return { position: r.position, question, selectedOptionId: r.selectedOptionId };
    });
  }

  /** Javob (yakunlanguncha o'zgartirish mumkin). Faqat vaqt ichida — tekshiruv UPDATE shartida. */
  async answer(userId: string, id: string, position: number, optionId: string): Promise<MockExamStateDto> {
    const { user } = await this.userAccess(userId);
    const attempt = await this.load(userId, id);
    if (attempt.status !== "in_progress") {
      throw conflict(attempt.status === "expired" ? "MOCK_EXAM_TIME_UP" : "MOCK_EXAM_FINISHED", attempt.status === "expired" ? "Vaqt tugadi" : "Imtihon yakunlangan");
    }
    const item = await this.prisma.mockExamItem.findUnique({ where: { attemptId_position: { attemptId: id, position } } });
    if (!item) throw notFound();
    const snapshot = item.snapshot as unknown as MockExamSnapshot;
    if (!snapshot.options.some((o) => o.id === optionId)) throw new BadRequestException({ statusCode: 400, code: "OPTION_INVALID", message: "Variant ushbu savolga tegishli emas" });

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.mockExamItem.updateMany({
        where: { id: item.id, attempt: { status: "in_progress", deadlineAt: { gte: now } } },
        data: { selectedOptionId: optionId, correct: optionId === item.correctOptionId, answeredAt: now },
      });
      if (saved.count === 0) return null;
      const answered = await tx.mockExamItem.count({ where: { attemptId: id, selectedOptionId: { not: null } } });
      return tx.mockExamAttempt.update({ where: { id }, data: { answered }, include: itemsInclude });
    });
    if (!updated) {
      const fresh = await this.load(userId, id);
      throw conflict(fresh.status === "expired" ? "MOCK_EXAM_TIME_UP" : "MOCK_EXAM_FINISHED", fresh.status === "expired" ? "Vaqt tugadi" : "Imtihon yakunlangan");
    }
    return this.state(updated, user.phone);
  }

  /** "Testni yakunlash": javob berilmaganlar xato hisoblanadi. */
  async finish(userId: string, id: string): Promise<MockExamStateDto> {
    const { user } = await this.userAccess(userId);
    const attempt = await this.load(userId, id);
    if (attempt.status === "in_progress") {
      const correct = await this.prisma.mockExamItem.count({ where: { attemptId: id, correct: true } });
      await this.prisma.mockExamAttempt.updateMany({
        where: { id, status: "in_progress" },
        data: { status: "finished", finishedAt: new Date(), correct, passed: correct >= attempt.passCorrect },
      });
      await recomputeLeaderboard(this.prisma, [userId]);
    }
    return this.state(await this.load(userId, id), user.phone);
  }

  /** Yakunlangan urinish tahlili — har savol: tanlangan, to'g'ri javob; izoh faqat obunachiga. */
  async review(userId: string, id: string): Promise<{ summary: MockExamSummaryDto; items: MockExamReviewItemDto[] }> {
    const { unlimited } = await this.userAccess(userId);
    const attempt = await this.load(userId, id);
    if (attempt.status === "in_progress") throw conflict("MOCK_EXAM_IN_PROGRESS", "Imtihon hali yakunlanmagan");
    const rows = await this.prisma.mockExamItem.findMany({ where: { attemptId: id }, orderBy: { position: "asc" } });
    return { summary: summary(attempt), items: rows.map((r) => this.reviewItem(r, unlimited)) };
  }

  private reviewItem(r: { position: number; snapshot: Prisma.JsonValue; selectedOptionId: string | null; correctOptionId: string; correct: boolean | null }, unlimited: boolean): MockExamReviewItemDto {
    const { explanation, ...question } = r.snapshot as unknown as MockExamSnapshot;
    return {
      position: r.position,
      question,
      selectedOptionId: r.selectedOptionId,
      correctOptionId: r.correctOptionId,
      result: r.selectedOptionId === null ? "unanswered" : r.correct ? "correct" : "wrong",
      explanation: unlimited ? explanation : null,
      explanationLocked: !unlimited && explanation !== null,
    };
  }

  /** "Mening natijalarim": yakunlangan urinishlar va jami ko'rsatkichlar. */
  async results(userId: string) {
    await this.userAccess(userId);
    await this.expireOverdue(userId);
    const rows = await this.prisma.mockExamAttempt.findMany({ where: { userId, status: { not: "in_progress" } }, orderBy: { startedAt: "desc" }, take: 100 });
    const items = rows.map((r) => summary(r));
    const avg = items.length ? Math.round((items.reduce((a, r) => a + r.correct, 0) / items.length) * 10) / 10 : null;
    const pct = (r: { correct: number; total: number }) => (r.total ? (r.correct / r.total) * 100 : 0);
    // Savollar soni urinishlarda har xil bo'lishi mumkin (admin sozlamasi o'zgargan) — foiz asosiy.
    const totals = new Set(items.map((r) => r.total));
    const best = items.reduce<MockExamSummaryDto | null>((b, r) => (!b || pct(r) > pct(b) ? r : b), null);
    return {
      attempts: items.length,
      passed: items.filter((r) => r.passed).length,
      averageCorrect: avg,
      bestCorrect: items.length ? Math.max(...items.map((r) => r.correct)) : null,
      /** Hamma urinishda savollar soni bir xil bo'lsa — o'sha son, aks holda null (faqat foiz ko'rsatiladi). */
      sameTotal: totals.size === 1 ? [...totals][0] : null,
      averagePercent: items.length ? Math.round(items.reduce((a, r) => a + pct(r), 0) / items.length) : null,
      best: best ? { correct: best.correct, total: best.total, percent: Math.round(pct(best)) } : null,
      items,
    };
  }

  /**
   * "Mening xato savollarim": yakunlangan imtihonlardagi xato va javobsiz savollar.
   * Bir savol bir necha marta xato qilinsa — eng oxirgisi (bitta qator).
   */
  async mistakes(userId: string) {
    const { unlimited } = await this.userAccess(userId);
    await this.expireOverdue(userId);
    const [exams, rows] = await Promise.all([
      this.prisma.mockExamAttempt.count({ where: { userId, status: { not: "in_progress" } } }),
      this.prisma.mockExamItem.findMany({
        where: { attempt: { userId, status: { not: "in_progress" } }, OR: [{ correct: false }, { selectedOptionId: null }] },
        orderBy: [{ attempt: { startedAt: "desc" } }, { position: "asc" }],
        include: { attempt: { select: { id: true, startedAt: true } } },
        take: 1000,
      }),
    ]);
    const seen = new Set<string>();
    const items = rows
      .filter((r) => (seen.has(r.questionId) ? false : (seen.add(r.questionId), true)))
      .map((r) => ({ ...this.reviewItem(r, unlimited), attemptId: r.attempt.id, examDate: r.attempt.startedAt }));
    return { exams, total: items.length, items };
  }

  async mistakesCount(userId: string): Promise<number> {
    const rows = await this.prisma.mockExamItem.findMany({
      where: { attempt: { userId, status: { not: "in_progress" } }, OR: [{ correct: false }, { selectedOptionId: null }] },
      select: { questionId: true },
      distinct: ["questionId"],
    });
    return rows.length;
  }

  // ── Admin ──

  /** Sozlamalar + biletlardagi takrorsiz savollar soni (savollar soni shundan oshsa, imtihon boshlanmaydi). */
  async getSettings(): Promise<MockExamSettings & { available: number }> {
    const [settings, pool] = await Promise.all([loadMockExamSettings(this.prisma), this.pool()]);
    return { ...settings, available: pool.length };
  }

  async setSettings(admin: AdminUser, ip: string, input: MockExamSettings): Promise<MockExamSettings> {
    if (input.passCorrect > input.questions) {
      throw new BadRequestException({ statusCode: 400, code: "PASS_ABOVE_TOTAL", message: "O'tish chegarasi savollar sonidan oshmasligi kerak" });
    }
    const before = await loadMockExamSettings(this.prisma);
    const after = normalizeSettings(input);
    await this.prisma.$transaction(async (tx) => {
      await tx.appSetting.upsert({ where: { key: MOCK_EXAM_SETTINGS_KEY }, create: { key: MOCK_EXAM_SETTINGS_KEY, value: { ...after } }, update: { value: { ...after } } });
      await this.audit.log(admin, ip, { action: "mock_exam.settings", entityType: "setting", entityId: MOCK_EXAM_SETTINGS_KEY, before, after }, tx);
    });
    return after;
  }
}

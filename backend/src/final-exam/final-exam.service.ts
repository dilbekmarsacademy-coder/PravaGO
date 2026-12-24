import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type FinalExamAttempt, type FinalExamStatus, type FinalExamType } from "@prisma/client";
import { AccessService } from "../access/access.service";
import type { AdminUser } from "../admin/admin-request";
import { AuditService } from "../admin/audit.service";
import { toLocalizedText } from "../common/localized-text";
import { initialOrder, isOrderLocked, reshuffle } from "../common/option-order";
import { OPTION_ORDER, STUDENT_QUESTION_WHERE, approvedExplanation, optionText, questionText, toKeywordsDto } from "../common/question-content";
import { PASS_PERCENT, parseCourseSlug } from "../common/rules";
import { LESSONS, lessonTopicSlug } from "../lessons/lessons.config";
import { userSearch } from "../payments/payments.service";
import { PrismaService } from "../prisma/prisma.service";
import { WeeklyResetService } from "../weekly-reset/weekly-reset.service";
import { computeCourseAccess } from "../access/access.service";
import { examWindow, type ExamWindow, type ScheduledKind } from "../weekly-reset/weekly-schedule";
import { activeGrant, activeGrantWhere, countFrom, grantExpiry, requiresCourse, type GrantDuration } from "./exam-access";
import { buildFailureNote, buildLetter, type WeakTopic } from "./letter";
import { FINAL_EXAM_MAX_ATTEMPTS, FINAL_EXAM_MAX_MISTAKES, FINAL_EXAM_REQUIRES_COURSE, FINAL_EXAM_TYPES, averagePercent, certificateNumber, isPassed, scorePercent } from "./rules";
import { selectExamQuestions, type PoolQuestion } from "./selection";

// Yakuniy ichki imtihon (7-kun). Savollar faqat 1–6-kun mavzu testlaridan.
// Vaqt faqat serverda (startedAt, expiresAt); klient `remainingMs` bo'yicha
// ko'rsatadi. Javob variant ID bo'yicha serverda tekshiriladi; to'g'ri variant
// faqat shu savolga javob saqlangandan keyin qaytadi (oldindan fosh bo'lmaydi).
// 3-xatoda urinish darhol FAILED bilan yakunlanadi. Har turga 10 ta urinish; 10 tasi tugagach
// o'rtacha >= 98% bo'lsa — sertifikat (faqat server qaroriga ko'ra).

/** Urinishdagi bitta savol (FinalExamAttempt.questions elementi). */
export interface AttemptQuestion {
  questionId: string;
  topicId: string;
  topicSlug: string;
  day: number;
  /** Ko'rsatiladigan variantlar tartibi (ID'lar). */
  optionOrder: string[];
  /** "Hammasi to'g'ri" kabi variantli savol — tartib o'zgarmaydi. */
  locked: boolean;
  /** Imtihon tugagach yoziladi. */
  correct?: boolean;
}

/** `correct` — javob paytida server hisoblagan natija (eski yozuvlarda yo'q). */
export type AttemptAnswers = Record<string, { optionId: string; answeredAt: string; correct?: boolean }>;

export type ExamOutcome = "in_progress" | "passed" | "failed";

const COUNTED = { archivedAt: null } satisfies Prisma.FinalExamAttemptWhereInput;
/** Faol sertifikat: to'liq nollashda arxivlanganlari kabinetda ko'rinmaydi va qayta berishga to'sqinlik qilmaydi. */
const ACTIVE_CERT = { archivedAt: null } satisfies Prisma.CertificateWhereInput;

function windowDto(w: ExamWindow) {
  return { enforced: w.enforced, open: w.open, opensAt: w.opensAt?.toISOString() ?? null, closesAt: w.closesAt?.toISOString() ?? null };
}

/** Admin ochgan ruxsat (kabinet va admin uchun). */
function grantDto(g: { id: string; grantedAt: Date; expiresAt: Date | null; ignoreCourse: boolean } | null) {
  return g ? { id: g.id, grantedAt: g.grantedAt.toISOString(), expiresAt: g.expiresAt?.toISOString() ?? null, ignoreCourse: g.ignoreCourse } : null;
}

function conflict(code: string, message: string, extra: Record<string, unknown> = {}): ConflictException {
  return new ConflictException({ statusCode: 409, code, message, ...extra });
}

function questionsOf(a: Pick<FinalExamAttempt, "questions">): AttemptQuestion[] {
  return a.questions as unknown as AttemptQuestion[];
}

function answersOf(a: Pick<FinalExamAttempt, "answers">): AttemptAnswers {
  return (a.answers ?? {}) as unknown as AttemptAnswers;
}

function remainingMs(a: Pick<FinalExamAttempt, "status" | "expiresAt">, now = Date.now()): number {
  return a.status === "IN_PROGRESS" ? Math.max(0, a.expiresAt.getTime() - now) : 0;
}

/** Urinish qisqa ko'rinishi (ro'yxatlar uchun) — to'g'ri javobsiz. */
function attemptSummary(a: FinalExamAttempt) {
  const answered = Object.keys(answersOf(a)).length;
  const done = a.status !== "IN_PROGRESS";
  return {
    id: a.id,
    type: a.type,
    status: a.status,
    startedAt: a.startedAt,
    expiresAt: a.expiresAt,
    finishedAt: a.finishedAt,
    total: a.totalQuestions,
    answered,
    correct: done ? a.correctCount : null,
    percent: done ? a.scorePercent : null,
    /** Sarflangan vaqt (soniya): yakunlangan urinishda boshlanishdan tugashgacha. */
    durationSec: done && a.finishedAt ? durationSec(a.startedAt, a.finishedAt) : null,
  };
}

function durationSec(startedAt: Date, finishedAt: Date): number {
  return Math.max(0, Math.round((finishedAt.getTime() - startedAt.getTime()) / 1000));
}

const userBrief = { id: true, firstName: true, lastName: true, phone: true, login: true, type: true } satisfies Prisma.UserSelect;

@Injectable()
export class FinalExamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly weekly: WeeklyResetService,
  ) {
    // Yangi jadval reset'idan oldin faol urinishlar baholanib yopiladi (WeeklyResetService → closeExams).
    this.weekly.registerExamCloser((kind, cutoff, now) => this.closeForReset(kind, cutoff, now));
  }

  /**
   * "exam" (shanba 01:00): chegaradan oldin boshlangan faol urinishlar (exempt'dan tashqari)
   * baholanib EXPIRED bilan yopiladi — berilgan javoblar hisoblanadi, javobsizlar xato,
   * sertifikat tekshiruvi ishlaydi; keyin reset ularni arxivlaydi.
   * "daily" (dushanba 22:00): vaqti o'tgan (22:00 da tugagan) urinishlar yopiladi.
   */
  private async closeForReset(kind: ScheduledKind, cutoff: Date, now: Date): Promise<void> {
    if (kind === "daily") return this.expireOverdue();
    const active = await this.prisma.finalExamAttempt.findMany({
      where: { status: "IN_PROGRESS", archivedAt: null, startedAt: { lt: cutoff }, user: { weeklyResetExempt: false } },
    });
    for (const a of active) await this.finalize(a, "EXPIRED", a.expiresAt.getTime() < now.getTime() ? a.expiresAt : now);
  }

  // ── Qulf va savollar bazasi ──

  /** Savollar bazasi: 1–6-kun kurs mavzulari, o'quvchiga ko'rinadigan savollar. */
  async pool(): Promise<(PoolQuestion & { topicSlug: string })[]> {
    const rows = await this.prisma.question.findMany({
      where: { ...STUDENT_QUESTION_WHERE, topic: { kind: "course", deletedAt: null } },
      select: { id: true, topicId: true, topic: { select: { slug: true } } },
    });
    return rows.flatMap((q) => {
      const day = parseCourseSlug(q.topic.slug)?.day;
      return day !== undefined && day >= 1 && day <= 6 ? [{ id: q.id, topicId: q.topicId, topicSlug: q.topic.slug, day }] : [];
    });
  }

  /**
   * 1–6-kun mavzulari tugaganmi (kabinetdagi isFinalExamUnlocked bilan bir xil):
   * testi bor mavzu — biror urinishda >= 98%; testsiz (faqat video) mavzu — video ko'rilgan.
   * Admin "hammasini ochgan" o'quvchiga — ochiq.
   */
  async unlockState(userId: string): Promise<{ unlocked: boolean; remainingTopics: number }> {
    if (await this.access.hasUnlockAll(userId)) return { unlocked: true, remainingTopics: 0 };
    const topics = await this.prisma.topic.findMany({
      where: { kind: "course", deletedAt: null },
      select: { id: true, slug: true, _count: { select: { questions: { where: STUDENT_QUESTION_WHERE } } } },
    });
    const regular = topics.filter((t) => {
      const day = parseCourseSlug(t.slug)?.day;
      return day !== undefined && day >= 1 && day <= 6;
    });
    const testTopics = regular.filter((t) => t._count.questions > 0);
    const testSlugs = new Set(testTopics.map((t) => t.slug));
    const lessonOnly = Object.keys(LESSONS).filter((id) => {
      const slug = lessonTopicSlug(id);
      const day = parseCourseSlug(slug)?.day;
      return day !== undefined && day >= 1 && day <= 6 && !testSlugs.has(slug);
    });
    if (testTopics.length === 0) return { unlocked: false, remainingTopics: 0 };
    const [passed, watched] = await Promise.all([
      this.prisma.topicTestAttempt.findMany({
        where: { userId, topicId: { in: testTopics.map((t) => t.id) }, percent: { gte: PASS_PERCENT } },
        select: { topicId: true },
        distinct: ["topicId"],
      }),
      lessonOnly.length
        ? // firstCompletedAt — haftalik yangilanishda nollanmaydi: bir marta ochilgan imtihon qayta yopilmaydi.
          this.prisma.lessonProgress.findMany({ where: { userId, lessonId: { in: lessonOnly }, OR: [{ completedAt: { not: null } }, { firstCompletedAt: { not: null } }] }, select: { lessonId: true } })
        : Promise.resolve([]),
    ]);
    const remaining = testTopics.length - passed.length + (lessonOnly.length - new Set(watched.map((w) => w.lessonId)).size);
    return { unlocked: remaining === 0, remainingTopics: remaining };
  }

  /** Imtihon ochiqmi: kurs sharti o'chirilgan bo'lsa — hammaga (kursga kirish huquqi bilan). */
  async examLock(userId: string): Promise<{ unlocked: boolean; remainingTopics: number }> {
    const course = await this.unlockState(userId);
    return { unlocked: !requiresCourse(FINAL_EXAM_REQUIRES_COURSE) || course.unlocked, remainingTopics: course.remainingTopics };
  }

  private async assertUnlocked(userId: string): Promise<void> {
    const { unlocked, remainingTopics } = await this.examLock(userId);
    if (!unlocked) {
      throw new ForbiddenException({
        statusCode: 403,
        code: "FINAL_EXAM_LOCKED",
        remainingTopics,
        message: "Yakuniy imtihon uchun avval 1–6-kunlarning barcha mavzularini tugating",
      });
    }
  }

  // ── Urinishni yakunlash va sertifikat ──

  /**
   * Urinishni yakunlaydi: javoblar bazadagi to'g'ri variant ID'lari bilan
   * solishtiriladi (javobsiz — xato). Faqat IN_PROGRESS bo'lsa (parallel so'rovda
   * bittasi o'tadi). Keyin 10 ta urinish to'lgan bo'lsa — sertifikat.
   */
  private async finalize(attempt: FinalExamAttempt, status: Exclude<FinalExamStatus, "IN_PROGRESS">, finishedAt: Date): Promise<void> {
    const items = questionsOf(attempt);
    const answers = answersOf(attempt);
    const correctOptions = await this.prisma.option.findMany({
      where: { questionId: { in: items.map((q) => q.questionId) }, isCorrect: true },
      select: { id: true, questionId: true },
    });
    const correctIds = new Set(correctOptions.map((o) => o.id));
    const graded = items.map((q, i) => ({ ...q, correct: Boolean(answers[i] && correctIds.has(answers[i].optionId)) }));
    const correctCount = graded.filter((q) => q.correct).length;
    const updated = await this.prisma.finalExamAttempt.updateMany({
      where: { id: attempt.id, status: "IN_PROGRESS" },
      data: {
        status,
        finishedAt,
        correctCount,
        scorePercent: scorePercent(correctCount, attempt.totalQuestions),
        questions: graded as unknown as Prisma.InputJsonValue,
      },
    });
    if (updated.count > 0) await this.issueCertificateIfPassed(attempt.userId, attempt.type);
  }

  /** Vaqti o'tgan faol urinishlar — EXPIRED (fon vazifasi yo'q: o'qishda chaqiriladi). */
  async expireOverdue(userId?: string): Promise<void> {
    const overdue = await this.prisma.finalExamAttempt.findMany({
      where: { status: "IN_PROGRESS", expiresAt: { lt: new Date() }, ...(userId ? { userId } : {}) },
    });
    for (const a of overdue) await this.finalize(a, "EXPIRED", a.expiresAt);
  }

  /** Hisobga olinadigan (arxivlanmagan) urinishlar, vaqt bo'yicha. */
  /**
   * Hisobga olinadigan urinishlar: arxivlanmagan va oxirgi admin "yangilash"dan keyin boshlangan.
   * Yangilashdan oldingilari o'chirilmaydi — `previous()` da (tarix), haftalik arxiv ularni ham oladi.
   */
  private async counted(userId: string, type: FinalExamType) {
    const from = await countFrom(this.prisma, userId, type);
    return this.prisma.finalExamAttempt.findMany({ where: { userId, type, ...COUNTED, ...(from ? { startedAt: { gte: from } } : {}) }, orderBy: { startedAt: "asc" } });
  }

  /** Yangilashdan oldingi (hali haftalik arxivlanmagan) urinishlar. */
  private async previous(userId: string, type: FinalExamType) {
    const from = await countFrom(this.prisma, userId, type);
    if (!from) return [];
    return this.prisma.finalExamAttempt.findMany({ where: { userId, type, ...COUNTED, startedAt: { lt: from } }, orderBy: { startedAt: "asc" } });
  }

  /** Tugallanmagan urinish (yangilashdan oldin boshlangan bo'lsa ham — u buzilmaydi). */
  private activeAttempt(userId: string, type: FinalExamType) {
    return this.prisma.finalExamAttempt.findFirst({ where: { userId, type, ...COUNTED, status: "IN_PROGRESS" } });
  }

  /** 10 ta urinish yakunlangan va o'rtacha >= 98% — sertifikat (bir turga bitta). */
  async issueCertificateIfPassed(userId: string, type: FinalExamType) {
    // Avval berilgan (faol) sertifikat saqlanadi — bir turga bitta (yangilashdan keyin ham ikkinchisi berilmaydi).
    const existing = await this.prisma.certificate.findFirst({ where: { userId, examType: type, ...ACTIVE_CERT } });
    if (existing) return existing;
    const attempts = (await this.counted(userId, type)).filter((a) => a.status !== "IN_PROGRESS");
    const percents = attempts.slice(0, FINAL_EXAM_MAX_ATTEMPTS).map((a) => a.scorePercent);
    if (!isPassed(percents)) return null;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true } });
    const fullName = [user?.firstName, user?.lastName].map((s) => s?.trim()).filter(Boolean).join(" ").slice(0, 120);
    const letter = buildLetter({ questions: FINAL_EXAM_TYPES[type].questions, percents });
    const [{ n }] = await this.prisma.$queryRaw<{ n: number }[]>`SELECT nextval(pg_get_serial_sequence('"Certificate"', 'serial'))::int AS n`;
    const issuedAt = new Date();
    try {
      return await this.prisma.certificate.create({
        data: {
          serial: n,
          certificateNumber: certificateNumber(issuedAt.getFullYear(), n),
          userId,
          examType: type,
          averagePercent: averagePercent(percents)!,
          attemptsCount: percents.length,
          fullName,
          letterText: letter.text,
          letterTone: letter.tone,
          issuedAt,
        },
      });
    } catch (err) {
      // Parallel yakunlash — sertifikat allaqachon yaratilgan.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return this.prisma.certificate.findFirst({ where: { userId, examType: type, ...ACTIVE_CERT } });
      }
      throw err;
    }
  }

  // ── Kabinet ──

  /** Mavzular bo'yicha xato ulushi (yakunlangan urinishlar) — eng ko'p xato qilingan 3 tasi. */
  private async weakTopics(attempts: FinalExamAttempt[]): Promise<WeakTopic[]> {
    const stats = new Map<string, { total: number; wrong: number }>();
    for (const a of attempts) {
      for (const q of questionsOf(a)) {
        const s = stats.get(q.topicId) ?? { total: 0, wrong: 0 };
        s.total += 1;
        if (!q.correct) s.wrong += 1;
        stats.set(q.topicId, s);
      }
    }
    const ranked = [...stats.entries()]
      .filter(([, s]) => s.total >= 2 && s.wrong > 0)
      .map(([topicId, s]) => ({ topicId, errorPercent: Math.round((s.wrong / s.total) * 1000) / 10 }))
      .sort((a, b) => b.errorPercent - a.errorPercent)
      .slice(0, 3);
    const titles = new Map(
      (await this.prisma.topic.findMany({ where: { id: { in: ranked.map((r) => r.topicId) } }, select: { id: true, title: true } })).map((t) => [t.id, t.title]),
    );
    return ranked.map((r) => ({ title: titles.get(r.topicId) ?? "", errorPercent: r.errorPercent })).filter((r) => r.title);
  }

  private async typeOverview(userId: string, type: FinalExamType) {
    const [attempts, previous, active] = await Promise.all([this.counted(userId, type), this.previous(userId, type), this.activeAttempt(userId, type)]);
    const finished = attempts.filter((a) => a.status !== "IN_PROGRESS");
    const percents = finished.map((a) => a.scorePercent);
    // Natija faqat joriy davr (yangilashdan keyingi) urinishlaridan.
    const passedNow = finished.length >= FINAL_EXAM_MAX_ATTEMPTS && isPassed(percents.slice(0, FINAL_EXAM_MAX_ATTEMPTS));
    const certificate = passedNow ? await this.issueCertificateIfPassed(userId, type) : null;
    const outcome: ExamOutcome = finished.length < FINAL_EXAM_MAX_ATTEMPTS ? "in_progress" : certificate ? "passed" : "failed";
    return {
      type,
      ...FINAL_EXAM_TYPES[type],
      maxAttempts: FINAL_EXAM_MAX_ATTEMPTS,
      attemptsUsed: attempts.length,
      attemptsLeft: Math.max(0, FINAL_EXAM_MAX_ATTEMPTS - attempts.length),
      average: averagePercent(percents),
      attempts: attempts.map(attemptSummary),
      /** Admin yangilashidan oldingi urinishlar — faqat tarix, hisobga kirmaydi. */
      previousAttempts: previous.map(attemptSummary),
      active: active ? { id: active.id, remainingMs: remainingMs(active) } : null,
      outcome,
      certificate: certificate ? { certificateNumber: certificate.certificateNumber, averagePercent: certificate.averagePercent, celebrated: certificate.celebratedAt !== null } : null,
      failureNote: outcome === "failed" ? buildFailureNote({ questions: FINAL_EXAM_TYPES[type].questions, percents }, await this.weakTopics(finished)) : null,
    };
  }

  /** Kabinet: qulf holati va har tur bo'yicha urinishlar, o'rtacha, natija. */
  async overview(userId: string) {
    await this.access.assertCourseAccess(userId);
    // Shanba 01:00 / dushanba 22:00 reset'i kechikkan bo'lsa — shu yerda (xato so'rovni buzmaydi).
    await this.weekly.safeCatchUp();
    await this.expireOverdue(userId);
    const now = new Date();
    const window = examWindow(now);
    const [lock, poolSize, q20, q50, grant] = await Promise.all([
      this.examLock(userId),
      this.pool().then((p) => p.length),
      this.typeOverview(userId, "Q20"),
      this.typeOverview(userId, "Q50"),
      activeGrant(this.prisma, userId, now),
    ]);
    // Admin shaxsan ochgan: oyna yopiq bo'lsa ham ochiq ko'rinadi (yopilish — ruxsat muddati).
    const granted = Boolean(grant) && window.enforced && !window.open;
    return {
      ...lock,
      unlocked: lock.unlocked || Boolean(grant?.ignoreCourse),
      poolSize,
      passAverage: 98,
      types: [q20, q50],
      serverNow: now.toISOString(),
      window: windowDto(granted ? { enforced: true, open: true, opensAt: null, closesAt: null } : window),
      adminGrant: granted ? grantDto(grant) : null,
    };
  }

  async start(userId: string, type: FinalExamType) {
    await this.access.assertCourseAccess(userId);
    await this.weekly.safeCatchUp();
    // Imtihon oynasi (WEEKLY_SCHEDULE_START dan keyin): shanba 01:00 — dushanba 22:00. Faqat server soati.
    const window = examWindow(new Date());
    // Oyna yopiq bo'lsa — faqat admin shaxsan ochgan foydalanuvchiga (tarif va sayt tekshiruvi yuqorida o'zgarmaydi).
    const grant = window.open ? null : await activeGrant(this.prisma, userId);
    if (!window.open && !grant) {
      throw new ForbiddenException({
        statusCode: 403,
        code: "FINAL_EXAM_CLOSED",
        opensAt: window.opensAt?.toISOString() ?? null,
        message: "Imtihon yopiq — shanba 01:00 da ochiladi",
      });
    }
    if (!grant?.ignoreCourse) await this.assertUnlocked(userId);
    await this.expireOverdue(userId);
    const attempts = await this.counted(userId, type);
    const active = await this.activeAttempt(userId, type);
    if (active) throw conflict("FINAL_EXAM_ACTIVE", "Tugallanmagan urinish bor — avval uni davom ettiring", { attemptId: active.id });
    if (attempts.length >= FINAL_EXAM_MAX_ATTEMPTS) throw conflict("FINAL_EXAM_NO_ATTEMPTS", "Bu tur uchun 10 ta urinish tugagan");

    const { questions: count, minutes } = FINAL_EXAM_TYPES[type];
    const pool = await this.pool();
    if (pool.length < count) throw conflict("FINAL_EXAM_NOT_ENOUGH", `Bazada ${pool.length} ta savol bor`, { available: pool.length });
    // Oldingi urinishlarda chiqqan savollar ustuvor emas (ikkala tur, arxivlanganlar ham).
    const previous = await this.prisma.finalExamAttempt.findMany({ where: { userId }, select: { questions: true } });
    const seen = new Set(previous.flatMap((a) => questionsOf(a).map((q) => q.questionId)));
    const picked = selectExamQuestions(pool, seen, count);
    const options = await this.prisma.option.findMany({
      where: { questionId: { in: picked.map((q) => q.id) } },
      orderBy: OPTION_ORDER,
      select: { id: true, questionId: true, text: true, textLatn: true, textRu: true },
    });
    const byQuestion = new Map<string, typeof options>();
    for (const o of options) byQuestion.set(o.questionId, [...(byQuestion.get(o.questionId) ?? []), o]);
    const items: AttemptQuestion[] = picked.map((q) => {
      const list = byQuestion.get(q.id) ?? [];
      const locked = isOrderLocked(list);
      return { questionId: q.id, topicId: q.topicId, topicSlug: (q as PoolQuestion & { topicSlug: string }).topicSlug, day: q.day, locked, optionOrder: initialOrder(list.map((o) => o.id), locked) };
    });

    const now = new Date();
    // Oyna dushanba 22:00 da yopiladi: urinish ham shu vaqtdan oshmaydi (keyin avtomatik yakunlanadi).
    const fullEnd = now.getTime() + minutes * 60_000;
    // Ruxsat bilan boshlangan urinish to'liq vaqtini oladi: ruxsat muddati tugasa ham oxirigacha yechiladi.
    const closesAt = grant ? Infinity : (examWindow(now).closesAt?.getTime() ?? Infinity);
    try {
      const attempt = await this.prisma.finalExamAttempt.create({
        data: {
          userId,
          type,
          startedAt: now,
          expiresAt: new Date(Math.min(fullEnd, closesAt)),
          totalQuestions: items.length,
          questions: items as unknown as Prisma.InputJsonValue,
        },
      });
      return this.state(attempt);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const other = await this.prisma.finalExamAttempt.findFirst({ where: { userId, type, status: "IN_PROGRESS" }, select: { id: true } });
        throw conflict("FINAL_EXAM_ACTIVE", "Tugallanmagan urinish bor", { attemptId: other?.id });
      }
      throw err;
    }
  }

  private async load(userId: string, id: string): Promise<FinalExamAttempt> {
    const attempt = await this.prisma.finalExamAttempt.findFirst({ where: { id, userId } });
    // Boshqa foydalanuvchining urinishi — mavjud emasdek (404).
    if (!attempt) throw new NotFoundException({ statusCode: 404, code: "FINAL_EXAM_NOT_FOUND", message: "Urinish topilmadi" });
    if (attempt.status === "IN_PROGRESS" && attempt.expiresAt.getTime() < Date.now()) {
      await this.finalize(attempt, "EXPIRED", attempt.expiresAt);
      return this.prisma.finalExamAttempt.findUniqueOrThrow({ where: { id } });
    }
    return attempt;
  }

  /** Urinish holati: taymer, savollar holati, urinish raqami va hozirgi o'rtacha. */
  private async state(a: FinalExamAttempt) {
    const all = await this.counted(a.userId, a.type);
    const index = all.findIndex((x) => x.id === a.id);
    const finishedOthers = all.filter((x) => x.status !== "IN_PROGRESS");
    const answers = answersOf(a);
    const done = a.status !== "IN_PROGRESS";
    const items = questionsOf(a);
    const finishedCount = finishedOthers.length;
    const passedNow = done && finishedCount >= FINAL_EXAM_MAX_ATTEMPTS && isPassed(finishedOthers.slice(0, FINAL_EXAM_MAX_ATTEMPTS).map((x) => x.scorePercent));
    const certificate = passedNow ? await this.prisma.certificate.findFirst({ where: { userId: a.userId, examType: a.type, ...ACTIVE_CERT } }) : null;
    return {
      ...attemptSummary(a),
      remainingMs: remainingMs(a),
      durationSec: durationSec(a.startedAt, a.finishedAt ?? new Date()),
      limitSec: FINAL_EXAM_TYPES[a.type].minutes * 60,
      attemptNo: index >= 0 ? index + 1 : null,
      archived: a.archivedAt !== null,
      attemptsUsed: all.length,
      maxAttempts: FINAL_EXAM_MAX_ATTEMPTS,
      /** Yakunlangan urinishlar o'rtachasi (shu urinish tugagan bo'lsa — u ham ichida). */
      average: averagePercent(finishedOthers.map((x) => x.scorePercent)),
      finishedAttempts: finishedCount,
      outcome: (finishedCount < FINAL_EXAM_MAX_ATTEMPTS ? "in_progress" : certificate ? "passed" : "failed") as ExamOutcome,
      certificateNumber: certificate?.certificateNumber ?? null,
      /** Shu urinishdagi xatolar va chegarasi ("Xatolar: 1 / 3"). */
      wrongCount: a.wrongCount,
      maxMistakes: FINAL_EXAM_MAX_MISTAKES,
      // Javob berilgan savolning natijasi darhol ma'lum (javobdan keyin ko'rsatiladi); javobsizniki — yo'q.
      items: items.map((q, i) => ({
        answered: Boolean(answers[i]),
        correct: done ? Boolean(q.correct) : answers[i] && typeof answers[i].correct === "boolean" ? answers[i].correct : null,
      })),
    };
  }

  async get(userId: string, id: string) {
    await this.access.assertCourseAccess(userId);
    return this.state(await this.load(userId, id));
  }

  /**
   * Savollar (urinishdagi tartibda, variantlar saqlangan tartibda). Javob berilgan
   * savolda — `feedback` (to'g'ri variant); javobsiz savolda to'g'ri javob yo'q.
   * Kalit so'zlar va izoh (`review`) — faqat imtihon tugagach.
   */
  async questions(userId: string, id: string) {
    await this.access.assertCourseAccess(userId);
    const attempt = await this.load(userId, id);
    const done = attempt.status !== "IN_PROGRESS";
    const items = questionsOf(attempt);
    const answers = answersOf(attempt);
    const rows = await this.prisma.question.findMany({
      where: { id: { in: items.map((q) => q.questionId) } },
      include: { options: { orderBy: OPTION_ORDER }, keywords: done },
    });
    const byId = new Map(rows.map((q) => [q.id, q]));
    return items.flatMap((item, position) => {
      const q = byId.get(item.questionId);
      if (!q) return [];
      const options = new Map(q.options.map((o) => [o.id, o]));
      const ordered = [...item.optionOrder.flatMap((oid) => options.get(oid) ?? []), ...q.options.filter((o) => !item.optionOrder.includes(o.id))];
      const selectedOptionId = answers[position]?.optionId ?? null;
      const correctOption = q.options.find((o) => o.isCorrect);
      return [
        {
          position,
          topicSlug: item.topicSlug,
          selectedOptionId,
          feedback: selectedOptionId
            ? { selectedOptionId, correct: selectedOptionId === correctOption?.id, correctOptionId: correctOption?.id ?? null }
            : null,
          question: {
            id: q.id,
            text: questionText(q),
            imageUrl: q.imageUrl,
            ...(q.imageSmallUrl ? { imageSmallUrl: q.imageSmallUrl } : {}),
            imageWidth: q.imageWidth,
            imageHeight: q.imageHeight,
            options: ordered.map((o) => ({ id: o.id, text: optionText(o) })),
            ...(item.locked ? { orderLocked: true } : {}),
          },
          review: done
            ? {
                selectedOptionId,
                correct: Boolean(selectedOptionId && selectedOptionId === correctOption?.id),
                correctOptionId: correctOption?.id ?? "",
                keyword: toLocalizedText(q.keyword, q.keywordRu),
                keywords: toKeywordsDto(q.keywords ?? null),
                explanation: approvedExplanation(q),
              }
            : null,
        },
      ];
    });
  }

  private assertInProgress(a: FinalExamAttempt): void {
    if (a.status === "EXPIRED") throw conflict("FINAL_EXAM_TIME_UP", "Vaqt tugadi — imtihon avtomatik yakunlandi");
    if (a.status === "FINISHED") throw conflict("FINAL_EXAM_FINISHED", "Imtihon yakunlangan");
    if (a.status === "FAILED") throw conflict("FINAL_EXAM_FAILED", `${FINAL_EXAM_MAX_MISTAKES} ta xato — imtihon to'xtatildi`);
  }

  /**
   * Javob: faqat vaqt ichida, bir savolga bir marta, xatolar chegarasidan oldin.
   * Saqlangandan keyin `feedback` (to'g'ri/xato va to'g'ri variant) qaytadi.
   * 3-xatoda urinish FAILED bilan yakunlanadi va keyingi javoblar qabul qilinmaydi.
   */
  async answer(userId: string, id: string, position: number, optionId: string) {
    await this.access.assertCourseAccess(userId);
    const attempt = await this.load(userId, id);
    this.assertInProgress(attempt);
    const item = questionsOf(attempt)[position];
    if (!item) throw new NotFoundException({ statusCode: 404, code: "FINAL_EXAM_NOT_FOUND", message: "Savol topilmadi" });
    if (!item.optionOrder.includes(optionId)) {
      const belongs = await this.prisma.option.count({ where: { id: optionId, questionId: item.questionId } });
      if (!belongs) throw new BadRequestException("Variant ushbu savolga tegishli emas");
    }
    const correctOption = await this.prisma.option.findFirst({ where: { questionId: item.questionId, isCorrect: true }, select: { id: true } });
    const correct = Boolean(correctOption && correctOption.id === optionId);
    const key = String(position);
    const value = JSON.stringify({ optionId, answeredAt: new Date().toISOString(), correct });
    // Atomar: faqat faol, muddati o'tmagan, xatolar chegarasiga yetmagan va shu savolga
    // hali javob berilmagan bo'lsa. Parallel javoblarda ham chegara oshmaydi (qator qulfi).
    const saved = await this.prisma.$executeRaw`
      UPDATE "FinalExamAttempt"
      SET "answers" = "answers" || jsonb_build_object(${key}::text, ${value}::jsonb),
          "wrongCount" = "wrongCount" + ${correct ? 0 : 1}
      WHERE "id" = ${id} AND "status" = 'IN_PROGRESS' AND "expiresAt" >= now()
        AND "wrongCount" < ${FINAL_EXAM_MAX_MISTAKES} AND NOT ("answers" ? ${key}::text)`;
    let fresh = await this.load(userId, id);
    if (saved === 0) {
      this.assertInProgress(fresh);
      if (fresh.expiresAt.getTime() < Date.now()) throw conflict("FINAL_EXAM_TIME_UP", "Vaqt tugadi");
      if (fresh.wrongCount >= FINAL_EXAM_MAX_MISTAKES) {
        await this.finalize(fresh, "FAILED", new Date());
        throw conflict("FINAL_EXAM_FAILED", `${FINAL_EXAM_MAX_MISTAKES} ta xato — imtihon to'xtatildi`);
      }
      throw conflict("FINAL_EXAM_ALREADY_ANSWERED", "Bu savolga javob berilgan");
    }
    if (fresh.status === "IN_PROGRESS") {
      if (fresh.wrongCount >= FINAL_EXAM_MAX_MISTAKES) {
        // 3-xato: urinish to'xtaydi (javobsizlar xato hisoblanadi), urinish sarflanadi.
        await this.finalize(fresh, "FAILED", new Date());
        fresh = await this.prisma.finalExamAttempt.findUniqueOrThrow({ where: { id } });
      } else if (Object.keys(answersOf(fresh)).length >= fresh.totalQuestions) {
        // Hamma savolga javob berildi — imtihon o'zi yakunlanadi.
        await this.finalize(fresh, "FINISHED", new Date());
        fresh = await this.prisma.finalExamAttempt.findUniqueOrThrow({ where: { id } });
      }
    }
    return {
      ...(await this.state(fresh)),
      feedback: { position, selectedOptionId: optionId, correct, correctOptionId: correctOption?.id ?? null },
    };
  }

  /**
   * Javob berilmay tashlab ketilgan savol: variantlar qayta aralashtiriladi (har biri
   * boshqa joyga) va saqlanadi — qaytganda boshqa tartib. Qulflangan savolda o'zgarmaydi.
   */
  async skip(userId: string, id: string, position: number) {
    await this.access.assertCourseAccess(userId);
    const attempt = await this.load(userId, id);
    this.assertInProgress(attempt);
    const item = questionsOf(attempt)[position];
    if (!item) throw new NotFoundException({ statusCode: 404, code: "FINAL_EXAM_NOT_FOUND", message: "Savol topilmadi" });
    if (item.locked || answersOf(attempt)[position]) return { position, optionOrder: item.optionOrder };
    const next = reshuffle(item.optionOrder);
    const path = `{${position},optionOrder}`;
    await this.prisma.$executeRaw`
      UPDATE "FinalExamAttempt"
      SET "questions" = jsonb_set("questions", ${path}::text[], ${JSON.stringify(next)}::jsonb)
      WHERE "id" = ${id} AND "status" = 'IN_PROGRESS' AND NOT ("answers" ? ${String(position)}::text)`;
    const fresh = await this.prisma.finalExamAttempt.findUniqueOrThrow({ where: { id } });
    return { position, optionOrder: questionsOf(fresh)[position].optionOrder };
  }

  /** "Yakunlash": javobsizlar xato. Vaqt o'tgan bo'lsa — EXPIRED. */
  async finish(userId: string, id: string) {
    await this.access.assertCourseAccess(userId);
    const attempt = await this.load(userId, id);
    if (attempt.status === "IN_PROGRESS") await this.finalize(attempt, "FINISHED", new Date());
    return this.state(await this.prisma.finalExamAttempt.findUniqueOrThrow({ where: { id } }));
  }

  // ── Sertifikatlar ──

  private certificateDto(c: { certificateNumber: string; examType: FinalExamType; averagePercent: number; attemptsCount: number; fullName: string; letterText: string; letterTone: string; issuedAt: Date; celebratedAt: Date | null }) {
    return {
      certificateNumber: c.certificateNumber,
      examType: c.examType,
      questions: FINAL_EXAM_TYPES[c.examType].questions,
      averagePercent: c.averagePercent,
      attemptsCount: c.attemptsCount,
      fullName: c.fullName,
      letterText: c.letterText,
      letterTone: c.letterTone,
      issuedAt: c.issuedAt,
      celebrated: c.celebratedAt !== null,
    };
  }

  async certificates(userId: string) {
    await this.access.assertCourseAccess(userId);
    const rows = await this.prisma.certificate.findMany({ where: { userId, ...ACTIVE_CERT }, orderBy: { issuedAt: "asc" } });
    return rows.map((c) => this.certificateDto(c));
  }

  private async ownCertificate(userId: string, number: string) {
    const c = await this.prisma.certificate.findFirst({ where: { userId, certificateNumber: number, ...ACTIVE_CERT } });
    if (!c) throw new NotFoundException({ statusCode: 404, code: "CERTIFICATE_NOT_FOUND", message: "Sertifikat topilmadi" });
    return c;
  }

  async certificate(userId: string, number: string) {
    await this.access.assertCourseAccess(userId);
    return this.certificateDto(await this.ownCertificate(userId, number));
  }

  /** Ism profilda bo'lmagan — o'quvchi bir marta kiritadi (keyin o'zgarmaydi). */
  async setCertificateName(userId: string, number: string, fullName: string) {
    await this.access.assertCourseAccess(userId);
    const c = await this.ownCertificate(userId, number);
    if (c.fullName) throw conflict("CERTIFICATE_NAME_SET", "Sertifikatdagi ism allaqachon kiritilgan");
    const name = fullName.trim().replace(/\s+/g, " ");
    if (name.length < 3) throw new BadRequestException("Ism va familiyani to'liq kiriting");
    await this.prisma.certificate.updateMany({ where: { id: c.id, fullName: "" }, data: { fullName: name } });
    return this.certificateDto(await this.ownCertificate(userId, number));
  }

  /** Tabrik ekrani ko'rildi — keyingi kirishda avtomatik chiqmaydi. */
  async markCelebrated(userId: string, number: string) {
    await this.access.assertCourseAccess(userId);
    const c = await this.ownCertificate(userId, number);
    if (!c.celebratedAt) await this.prisma.certificate.update({ where: { id: c.id }, data: { celebratedAt: new Date() } });
    return { ok: true };
  }

  /** Ommaviy tekshirish: faqat ism, natija, sana va tur. */
  async verify(number: string) {
    const c = await this.prisma.certificate.findUnique({ where: { certificateNumber: number } });
    if (!c) throw new NotFoundException({ statusCode: 404, code: "CERTIFICATE_NOT_FOUND", message: "Sertifikat topilmadi" });
    return {
      certificateNumber: c.certificateNumber,
      fullName: c.fullName,
      examType: c.examType,
      questions: FINAL_EXAM_TYPES[c.examType].questions,
      averagePercent: c.averagePercent,
      attemptsCount: c.attemptsCount,
      issuedAt: c.issuedAt,
    };
  }

  // ── Admin ──

  async adminList(query: { q?: string; page: number; pageSize: number }) {
    await this.expireOverdue();
    const where: Prisma.UserWhereInput = { finalExamAttempts: { some: {} }, ...(query.q?.trim() ? userSearch(query.q) : {}) };
    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          ...userBrief,
          finalExamAttempts: { where: COUNTED, orderBy: { startedAt: "asc" }, select: { type: true, status: true, scorePercent: true, startedAt: true } },
          certificates: { where: ACTIVE_CERT, select: { examType: true, certificateNumber: true, averagePercent: true } },
        },
      }),
    ]);
    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      items: users.map(({ finalExamAttempts, certificates, ...user }) => ({
        user,
        lastStartedAt: finalExamAttempts.at(-1)?.startedAt ?? null,
        types: (["Q20", "Q50"] as const).map((type) => {
          const list = finalExamAttempts.filter((a) => a.type === type);
          const cert = certificates.find((c) => c.examType === type);
          return {
            type,
            attemptsUsed: list.length,
            average: averagePercent(list.filter((a) => a.status !== "IN_PROGRESS").map((a) => a.scorePercent)),
            certificateNumber: cert?.certificateNumber ?? null,
          };
        }),
      })),
    };
  }

  async adminUser(userId: string) {
    await this.expireOverdue(userId);
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: userBrief });
    if (!user) throw new NotFoundException("Foydalanuvchi topilmadi");
    const [attempts, certificates, lock, access, from20, from50] = await Promise.all([
      this.prisma.finalExamAttempt.findMany({ where: { userId }, orderBy: { startedAt: "asc" } }),
      this.prisma.certificate.findMany({ where: { userId }, orderBy: { issuedAt: "asc" } }),
      this.examLock(userId),
      this.adminAccessState(userId),
      countFrom(this.prisma, userId, "Q20"),
      countFrom(this.prisma, userId, "Q50"),
    ]);
    const fromOf = { Q20: from20, Q50: from50 };
    return {
      user,
      unlocked: lock.unlocked,
      remainingTopics: lock.remainingTopics,
      access,
      types: (["Q20", "Q50"] as const).map((type) => {
        const from = fromOf[type];
        const open = attempts.filter((a) => a.type === type && a.archivedAt === null);
        const list = from ? open.filter((a) => a.startedAt >= from) : open;
        const previousPeriod = from ? open.filter((a) => a.startedAt < from) : [];
        const cert = certificates.find((c) => c.examType === type && c.archivedAt === null);
        return {
          type,
          ...FINAL_EXAM_TYPES[type],
          maxAttempts: FINAL_EXAM_MAX_ATTEMPTS,
          attemptsUsed: list.length,
          average: averagePercent(list.filter((a) => a.status !== "IN_PROGRESS").map((a) => a.scorePercent)),
          attempts: list.map(attemptSummary),
          archivedCount: attempts.filter((a) => a.type === type && a.archivedAt !== null).length,
          /** Admin yangilashidan oldingi urinishlar (hisobga kirmaydi, tarixda). */
          previousPeriodAttempts: previousPeriod.map(attemptSummary),
          countFrom: from?.toISOString() ?? null,
          hasActive: open.some((a) => a.status === "IN_PROGRESS"),
          certificate: cert ? { certificateNumber: cert.certificateNumber, averagePercent: cert.averagePercent, issuedAt: cert.issuedAt, fullName: cert.fullName } : null,
          // To'liq nollashda arxivlangan (o'quvchidan yashirilgan) sertifikatlar — faqat admin ko'radi.
          archivedCertificates: certificates
            .filter((c) => c.examType === type && c.archivedAt !== null)
            .map((c) => ({ certificateNumber: c.certificateNumber, averagePercent: c.averagePercent, issuedAt: c.issuedAt, fullName: c.fullName, archivedAt: c.archivedAt })),
        };
      }),
    };
  }

  /**
   * Admin: yakunlangan urinish savollari — o'quvchi javobi, to'g'ri javob va natija
   * (xato / javobsiz). Faol urinishda 409: imtihon davomida javoblar ko'rsatilmaydi.
   */
  async adminAttempt(attemptId: string) {
    await this.expireOverdue();
    const attempt = await this.prisma.finalExamAttempt.findUnique({ where: { id: attemptId } });
    if (!attempt) throw new NotFoundException({ statusCode: 404, code: "FINAL_EXAM_NOT_FOUND", message: "Urinish topilmadi" });
    if (attempt.status === "IN_PROGRESS") throw conflict("FINAL_EXAM_IN_PROGRESS", "Urinish hali yakunlanmagan");
    const items = questionsOf(attempt);
    const answers = answersOf(attempt);
    const rows = await this.prisma.question.findMany({
      where: { id: { in: items.map((q) => q.questionId) } },
      include: { options: { orderBy: OPTION_ORDER }, topic: { select: { slug: true, title: true } } },
    });
    const byId = new Map(rows.map((q) => [q.id, q]));
    return {
      ...attemptSummary(attempt),
      userId: attempt.userId,
      questions: items.map((item, position) => {
        const q = byId.get(item.questionId);
        const selectedOptionId = answers[position]?.optionId ?? null;
        const correctOptionId = q?.options.find((o) => o.isCorrect)?.id ?? null;
        const options = q ? new Map(q.options.map((o) => [o.id, o])) : new Map();
        const ordered = q ? [...item.optionOrder.flatMap((oid) => options.get(oid) ?? []), ...q.options.filter((o) => !item.optionOrder.includes(o.id))] : [];
        return {
          position,
          questionId: item.questionId,
          topicSlug: item.topicSlug,
          topicTitle: q?.topic.title ?? null,
          day: item.day,
          /** Savol bazadan o'chirilgan bo'lsa — matn yo'q. */
          text: q ? questionText(q) : null,
          imageUrl: q?.imageUrl ?? null,
          options: ordered.map((o) => ({ id: o.id, text: optionText(o) })),
          selectedOptionId,
          correctOptionId,
          answeredAt: answers[position]?.answeredAt ?? null,
          result: !selectedOptionId ? "skipped" : item.correct ? "correct" : "wrong",
        };
      }),
    };
  }

  /**
   * Urinishlarni nolga qaytarish: shu turdagi urinishlar arxivlanadi (tarix saqlanadi,
   * hisobga olinmaydi), faol urinish yopiladi. Berilgan sertifikat o'zgarmaydi.
   */
  async adminReset(admin: AdminUser, ip: string, userId: string, type: FinalExamType) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new NotFoundException("Foydalanuvchi topilmadi");
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.finalExamAttempt.updateMany({ where: { userId, type, status: "IN_PROGRESS" }, data: { status: "EXPIRED", finishedAt: now } });
      const archived = await tx.finalExamAttempt.updateMany({ where: { userId, type, archivedAt: null }, data: { archivedAt: now } });
      await this.audit.log(admin, ip, { action: "final_exam.reset", entityType: "user", entityId: userId, after: { type, archived: archived.count } }, tx);
      return archived.count;
    });
    return { userId, type, archived: result };
  }

  /**
   * To'liq restart (admin tugmasi): Q20 va Q50 — barcha urinishlar (jarayondagisi
   * EXPIRED bo'lib), o'rtacha va faol sertifikatlar arxivlanadi. Hech narsa
   * o'chirilmaydi: admin arxivda ko'radi, sertifikatning ommaviy tekshiruvi ishlaydi.
   * O'quvchi imtihonni boshidan (10 ta urinish bilan) topshiradi va yangi sertifikat oladi.
   */
  async adminRestart(admin: AdminUser, ip: string, userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new NotFoundException("Foydalanuvchi topilmadi");
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.finalExamAttempt.updateMany({ where: { userId, status: "IN_PROGRESS" }, data: { status: "EXPIRED", finishedAt: now } });
      const attempts = await tx.finalExamAttempt.updateMany({ where: { userId, archivedAt: null }, data: { archivedAt: now } });
      const certificates = await tx.certificate.updateMany({
        where: { userId, ...ACTIVE_CERT },
        data: { archivedAt: now, archiveWeekKey: `admin-restart-${now.toISOString().slice(0, 19)}` },
      });
      await this.audit.log(
        admin,
        ip,
        { action: "final_exam.restart", entityType: "user", entityId: userId, after: { attempts: attempts.count, certificates: certificates.count } },
        tx,
      );
      return { userId, attempts: attempts.count, certificates: certificates.count };
    });
  }

  // ── Admin: imtihonni shaxsan ochish va urinishlarni yangilash ──

  /** Ochishga to'siqlar (adminga ko'rsatiladi). course — faqat "shu shartsiz" belgisi bilan chetlab o'tiladi. */
  private async grantBlockers(userId: string): Promise<{ hard: string[]; course: { blocked: boolean; remainingTopics: number } }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true, siteAccessBlocked: true, type: true, centerAccess: true, paymentStatus: true, subscriptionUntil: true, subscriptionUnlimited: true },
    });
    if (!user) throw new NotFoundException("Foydalanuvchi topilmadi");
    const hard: string[] = [];
    if (!user.isActive) hard.push("ACCOUNT_BLOCKED");
    if (user.siteAccessBlocked) hard.push("SITE_CLOSED");
    if (!computeCourseAccess(user)) hard.push(user.type === "CENTER" ? "CENTER_ACCESS_DISABLED" : "NO_TARIFF");
    const lock = await this.examLock(userId);
    return { hard, course: { blocked: !lock.unlocked, remainingTopics: lock.remainingTopics } };
  }

  /** Admin sahifasi: jadval holati, shaxsiy ruxsat (kim, qachongacha), to'siqlar, urinishlar soni. */
  async adminAccessState(userId: string) {
    const now = new Date();
    const window = examWindow(now);
    const [grant, blockers, types] = await Promise.all([
      this.prisma.finalExamAccessGrant.findFirst({ where: activeGrantWhere(userId, now), orderBy: { grantedAt: "desc" } }),
      this.grantBlockers(userId),
      Promise.all(
        (["Q20", "Q50"] as const).map(async (type) => {
          const [list, active] = await Promise.all([this.counted(userId, type), this.activeAttempt(userId, type)]);
          return { type, used: list.length, max: FINAL_EXAM_MAX_ATTEMPTS, hasActive: Boolean(active) };
        }),
      ),
    ]);
    const admin = grant?.grantedById ? await this.prisma.admin.findUnique({ where: { id: grant.grantedById }, select: { name: true, login: true } }) : null;
    return {
      window: windowDto(window),
      grant: grant ? { ...grantDto(grant)!, grantedBy: admin ? admin.name || admin.login : null } : null,
      blockers: blockers.hard,
      course: blockers.course,
      types,
    };
  }

  /** Ochish (yoki muddatni almashtirish). Bir foydalanuvchiga bitta faol ruxsat; requestId — takror bosish bir marta. */
  async adminGrant(admin: AdminUser, ip: string, userId: string, input: { duration: GrantDuration; ignoreCourse?: boolean; requestId: string }) {
    const done = await this.prisma.finalExamAccessGrant.findUnique({ where: { requestId: input.requestId } });
    if (done) {
      if (done.userId !== userId) throw conflict("REQUEST_ID_REUSED", "So'rov ID'si boshqa foydalanuvchiga ishlatilgan");
      return { duplicate: true, ...(await this.adminAccessState(userId)) };
    }
    const blockers = await this.grantBlockers(userId);
    if (blockers.hard.length) throw conflict("FINAL_EXAM_GRANT_BLOCKED", "Imtihonni ochib bo'lmaydi", { reasons: blockers.hard });
    if (blockers.course.blocked && !input.ignoreCourse) {
      throw conflict("FINAL_EXAM_COURSE_NOT_FINISHED", "Foydalanuvchi kursni tugatmagan", { remainingTopics: blockers.course.remainingTopics });
    }
    const now = new Date();
    const expiresAt = grantExpiry(input.duration, now);
    try {
      await this.prisma.$transaction(async (tx) => {
        // Bir vaqtdagi ikki ochishda — navbat bilan (faol ruxsat bitta qoladi).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`final-exam-grant:${userId}`}))`;
        const prev = await activeGrant(tx, userId, now);
        if (prev) await tx.finalExamAccessGrant.update({ where: { id: prev.id }, data: { revokedAt: now, revokedById: admin.id } });
        const g = await tx.finalExamAccessGrant.create({
          data: { userId, expiresAt, ignoreCourse: Boolean(input.ignoreCourse), grantedById: admin.id, grantedAt: now, requestId: input.requestId },
        });
        await this.audit.log(
          admin,
          ip,
          {
            action: "final_exam.access_grant",
            entityType: "user",
            entityId: userId,
            before: prev ? { grantId: prev.id, expiresAt: prev.expiresAt } : null,
            after: { grantId: g.id, duration: input.duration, expiresAt, ignoreCourse: g.ignoreCourse, grantedAt: now },
          },
          tx,
        );
      });
    } catch (err) {
      // Parallel ikkinchi bosish (bir xil requestId) — birinchisi bajargan.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { duplicate: true, ...(await this.adminAccessState(userId)) };
      throw err;
    }
    return { duplicate: false, ...(await this.adminAccessState(userId)) };
  }

  /** Yopish: yangi urinish boshlanmaydi, boshlangani oxirigacha davom etadi. Takror — o'zgarishsiz. */
  async adminRevoke(admin: AdminUser, ip: string, userId: string) {
    if (!(await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw new NotFoundException("Foydalanuvchi topilmadi");
    const now = new Date();
    const closed = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`final-exam-grant:${userId}`}))`;
      const g = await activeGrant(tx, userId, now);
      if (!g) return 0;
      await tx.finalExamAccessGrant.update({ where: { id: g.id }, data: { revokedAt: now, revokedById: admin.id } });
      await this.audit.log(admin, ip, { action: "final_exam.access_revoke", entityType: "user", entityId: userId, before: { grantId: g.id, expiresAt: g.expiresAt }, after: { revokedAt: now } }, tx);
      return 1;
    });
    return { closed: closed === 1, ...(await this.adminAccessState(userId)) };
  }

  /**
   * Urinishlarni yangilash (20 talik, 50 talik yoki ikkalasi). Eski urinishlar o'chirilmaydi va arxivlanmaydi —
   * faqat yangi hisobga kirmaydi. Tugallanmagan urinish buzilmaydi (oxirigacha yechiladi, eski davrga tegishli).
   * Sertifikatlar saqlanadi. requestId — takror bosish bir marta.
   */
  async adminRefresh(admin: AdminUser, ip: string, userId: string, input: { types: FinalExamType[]; requestId: string }) {
    if (!(await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw new NotFoundException("Foydalanuvchi topilmadi");
    const types = [...new Set(input.types)].sort() as FinalExamType[];
    const prior = await this.prisma.finalExamCountReset.findMany({ where: { requestId: input.requestId } });
    if (prior.length) {
      if (prior.some((r) => r.userId !== userId)) throw conflict("REQUEST_ID_REUSED", "So'rov ID'si boshqa foydalanuvchiga ishlatilgan");
      return { duplicate: true, refreshed: prior.map((r) => ({ type: r.type, previousUsed: r.previousUsed })), ...(await this.adminAccessState(userId)) };
    }
    const now = new Date();
    try {
      const refreshed = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`final-exam-refresh:${userId}`}))`;
        const out: { type: FinalExamType; previousUsed: number; activeKept: boolean }[] = [];
        for (const type of types) {
          const from = await countFrom(tx, userId, type);
          const used = await tx.finalExamAttempt.count({ where: { userId, type, ...COUNTED, ...(from ? { startedAt: { gte: from } } : {}) } });
          const active = await tx.finalExamAttempt.count({ where: { userId, type, ...COUNTED, status: "IN_PROGRESS" } });
          await tx.finalExamCountReset.create({ data: { userId, type, resetAt: now, adminId: admin.id, previousUsed: used, requestId: input.requestId } });
          out.push({ type, previousUsed: used, activeKept: active > 0 });
        }
        await this.audit.log(admin, ip, { action: "final_exam.attempts_refresh", entityType: "user", entityId: userId, after: { types, refreshedAt: now, items: out } }, tx);
        return out;
      });
      return { duplicate: false, refreshed, ...(await this.adminAccessState(userId)) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return { duplicate: true, refreshed: [], ...(await this.adminAccessState(userId)) };
      }
      throw err;
    }
  }

  /** Yakuniy imtihon admin sahifasi: hozir shaxsan ochilganlar. */
  async adminGrants() {
    const now = new Date();
    const grants = await this.prisma.finalExamAccessGrant.findMany({
      where: activeGrantWhere(undefined, now),
      orderBy: { grantedAt: "desc" },
      take: 500,
      include: { user: { select: userBrief } },
    });
    const admins = new Map(
      (await this.prisma.admin.findMany({ where: { id: { in: grants.flatMap((g) => (g.grantedById ? [g.grantedById] : [])) } }, select: { id: true, name: true, login: true } })).map((a) => [a.id, a.name || a.login]),
    );
    return { items: grants.map((g) => ({ ...grantDto(g)!, user: g.user, grantedBy: g.grantedById ? (admins.get(g.grantedById) ?? null) : null })) };
  }
}

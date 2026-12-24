import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { STUDENT_QUESTION_WHERE } from "../common/question-content";
import { PASS_PERCENT } from "../common/rules";
import { recomputeLeaderboard } from "../community/leaderboard";
import { PrismaService } from "../prisma/prisma.service";
import type { AttemptAnswerDto, TestAttemptDto } from "./dto/test-attempt.dto";

/** Mavzu testi davomiyligini qidirishda shundan eski check-answer olinmaydi. */
export const TOPIC_ATTEMPT_LOOKBACK_MS = 3 * 60 * 60 * 1000;

@Injectable()
export class TestAttemptsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * To'liq mavzu testi natijasini saqlaydi. Foiz klientdan olinmaydi: har bir
   * javob bazadagi to'g'ri variant bilan solishtiriladi, mavzudan tashqari
   * savollar va takroriy javoblar hisobga olinmaydi; maxraj — mavzudagi barcha
   * testdagi savollar (javobi hali belgilanmaganlari hisobga kirmaydi).
   */
  async create(userId: string, slug: string, answers: AttemptAnswerDto[]): Promise<TestAttemptDto> {
    const topic = await this.prisma.topic.findUnique({
      where: { slug },
      select: { id: true, questions: { where: STUDENT_QUESTION_WHERE, select: { id: true, options: { where: { isCorrect: true }, select: { id: true } } } } },
    });
    if (!topic) throw new NotFoundException(`Mavzu topilmadi: ${slug}`);

    const correctByQuestion = new Map(topic.questions.map((q) => [q.id, q.options[0]?.id]));
    const seen = new Set<string>();
    let correct = 0;
    for (const answer of answers) {
      if (seen.has(answer.questionId) || !correctByQuestion.has(answer.questionId)) continue;
      seen.add(answer.questionId);
      if (correctByQuestion.get(answer.questionId) === answer.optionId) correct++;
    }
    const total = topic.questions.length;
    const percent = total > 0 ? Math.round((correct / total) * 100) : 0;
    // Davomiylik — faqat server vaqti: shu mavzu savollariga birinchi check-answer (oldingi urinishdan
    // keyin, ko'pi bilan 3 soat oldin) dan hozirgacha. Klient yuborgan vaqtga ishonilmaydi.
    const now = new Date();
    const previous = await this.prisma.topicTestAttempt.findFirst({
      where: { userId, topicId: topic.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    const from = new Date(Math.max(now.getTime() - TOPIC_ATTEMPT_LOOKBACK_MS, previous?.createdAt.getTime() ?? 0));
    const first = await this.prisma.answerLog.findFirst({
      where: { userId, questionId: { in: [...seen] }, createdAt: { gt: from, lte: now } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    });
    const durationSec = first ? Math.max(0, Math.floor((now.getTime() - first.createdAt.getTime()) / 1000)) : 0;
    const row = await this.prisma.topicTestAttempt.create({
      data: { userId, topicId: topic.id, correct, total, percent, answered: seen.size, durationSec, createdAt: now },
    });
    // Bilimlar jangi (bilet/mavzu testi kuniga bir marta).
    await recomputeLeaderboard(this.prisma, [userId]);
    return { topicSlug: slug, correct, total, percent, createdAt: row.createdAt };
  }

  /**
   * Foydalanuvchining joriy urinishlari (eskidan yangiga) — kabinet progressi uchun.
   * Haftalik yangilanishda arxivlanganlari qaytmaydi (faqat admin ko'radi).
   */
  async list(userId: string): Promise<TestAttemptDto[]> {
    const rows = await this.prisma.topicTestAttempt.findMany({
      where: { userId, archivedAt: null },
      orderBy: { createdAt: "asc" },
      take: 2000,
      include: { topic: { select: { slug: true } } },
    });
    return rows.map((r) => ({ topicSlug: r.topic.slug, correct: r.correct, total: r.total, percent: r.percent, createdAt: r.createdAt }));
  }

  /**
   * Haftalik yangilanishdan oldin o'tilgan (>= PASS_PERCENT) mavzular — faqat
   * slug'lar, natijalarsiz. Kabinetda keyingi mavzular ochiq qolishi uchun:
   * natijalar nolga tushadi, lekin qulf qayta yopilmaydi.
   * Bir martalik TO'LIQ nollash (triggeredBy = "full") va yangi jadvalning kunlik reset'i esa ketma-ketlikni
   * boshidan boshlaydi: undan oldin (yoki o'sha nollashda) arxivlanganlar hisoblanmaydi.
   */
  async passedBefore(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { weeklyResetExempt: true } });
    // Yangi jadvalning kunlik (dushanba 22:00) reset'i ham ketma-ketlikni boshidan boshlaydi —
    // exempt akkauntdan tashqari (unga kunlik reset tegmaydi). Tarix o'chirilmaydi: arxivdagi
    // urinishlar va WeeklyResultArchive joyida qoladi, faqat joriy hafta qulfi hisoblanadi.
    const relocking: Prisma.WeeklyResetWhereInput[] = [{ triggeredBy: "full" }];
    if (!user?.weeklyResetExempt) relocking.push({ weekKey: { startsWith: "daily-" } }, { weekKey: { startsWith: "manual-daily-" } });
    const lastFull = await this.prisma.weeklyReset.findFirst({
      where: { status: "done", userId: null, OR: relocking },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true },
    });
    const rows = await this.prisma.topicTestAttempt.findMany({
      where: { userId, archivedAt: lastFull ? { gt: lastFull.startedAt } : { not: null }, percent: { gte: PASS_PERCENT } },
      distinct: ["topicId"],
      select: { topic: { select: { slug: true } } },
    });
    return rows.map((r) => r.topic.slug);
  }
}

// v2 kabinet: bosh ekran hisoblagichlari, profil (faqat o'qish) va to'lov tarixi.
// Hammasi faqat joriy foydalanuvchining o'z ma'lumoti; obunasiz ham ochiq
// (pullik kontent — savollar, javoblar, videolar — bu yerda qaytmaydi).

import { Injectable } from "@nestjs/common";
import type { Prisma, Tariff } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { STUDENT_QUESTION_WHERE } from "../common/question-content";
import { computeCourseAccess } from "../access/access.service";

/** Saytda ko'rinadigan (chiqarilgan) savol: kurs mavzusida yoki nashr qilingan biletda. */
export const PUBLISHED_QUESTION_WHERE = {
  ...STUDENT_QUESTION_WHERE,
  topic: { deletedAt: null, OR: [{ kind: "course" }, { kind: "collection", published: true }] },
} satisfies Prisma.QuestionWhereInput;

const TOTAL_CACHE_MS = 5 * 60 * 1000;

/** Bilet: nashr qilingan, o'chirilmagan to'plam ("collection"). */
const PUBLISHED_TICKET_WHERE = { kind: "collection", published: true, deletedAt: null } satisfies Prisma.TopicWhereInput;

/** Bosh sahifa va meta matnlar uchun haqiqiy sonlar (ommaviy, keshlangan). */
export interface ContentStatsDto {
  /** Kamida bitta ko'rinadigan savoli bor nashr qilingan biletlar. */
  tickets: number;
  /** Shu biletlardagi ko'rinadigan savollar. */
  ticketQuestions: number;
  /** Saytdagi jami chiqarilgan savollar (kurs mavzulari + biletlar). */
  totalQuestions: number;
}

export interface KabinetSummaryDto {
  savedCount: number;
  /** "Mening xato savollarim" — alohida jadval keyingi bosqichda; hozircha 0. */
  mistakesCount: number;
  /** Saytdagi jami chiqarilgan savollar. */
  totalQuestions: number;
}

export interface KabinetProfileDto {
  firstName: string;
  lastName: string;
  phone: string | null;
  examStatus: string | null;
  type: "SELF" | "CENTER";
  access: boolean;
  /** Obuna holati: "active" | "expired" | "none"; markaz o'quvchisi — "center". */
  subscription: { status: "active" | "expired" | "none" | "center"; tariff: Tariff | null; expiresAt: Date | null; unlimited: boolean };
  hasPassword: boolean;
}

export interface PaymentHistoryItemDto {
  id: string;
  date: Date;
  method: "payme" | "click" | "manual";
  /** so'm */
  amount: number;
  status: "paid" | "pending" | "cancelled";
  tariff: Tariff | null;
}

@Injectable()
export class KabinetService {
  private total: { value: number; at: number } | null = null;
  private stats: { value: ContentStatsDto; at: number } | null = null;

  async contentStats(): Promise<ContentStatsDto> {
    if (this.stats && Date.now() - this.stats.at < TOTAL_CACHE_MS) return this.stats.value;
    const ticketQuestionWhere = { ...STUDENT_QUESTION_WHERE, topic: PUBLISHED_TICKET_WHERE } satisfies Prisma.QuestionWhereInput;
    const [tickets, ticketQuestions, totalQuestions] = await Promise.all([
      this.prisma.topic.count({ where: { ...PUBLISHED_TICKET_WHERE, questions: { some: STUDENT_QUESTION_WHERE } } }),
      this.prisma.question.count({ where: ticketQuestionWhere }),
      this.totalQuestions(),
    ]);
    const value = { tickets, ticketQuestions, totalQuestions };
    this.stats = { value, at: Date.now() };
    return value;
  }

  constructor(private readonly prisma: PrismaService) {}

  private async totalQuestions(): Promise<number> {
    if (this.total && Date.now() - this.total.at < TOTAL_CACHE_MS) return this.total.value;
    const value = await this.prisma.question.count({ where: PUBLISHED_QUESTION_WHERE });
    this.total = { value, at: Date.now() };
    return value;
  }

  async summary(userId: string): Promise<KabinetSummaryDto> {
    const [savedCount, totalQuestions] = await Promise.all([
      this.prisma.savedQuestion.count({ where: { userId, question: { deletedAt: null } } }),
      this.totalQuestions(),
    ]);
    return { savedCount, mistakesCount: 0, totalQuestions };
  }

  async profile(userId: string): Promise<KabinetProfileDto> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const access = computeCourseAccess(user);
    let status: KabinetProfileDto["subscription"]["status"];
    if (user.type === "CENTER") status = "center";
    else if (user.subscriptionUnlimited || user.paymentStatus === "PAID") status = "active";
    else if (user.subscriptionUntil) status = user.subscriptionUntil.getTime() > Date.now() ? "active" : "expired";
    else status = "none";
    return {
      firstName: user.firstName ?? "",
      lastName: user.lastName ?? "",
      phone: user.phone,
      examStatus: user.examStatus,
      type: user.type,
      access,
      subscription: {
        status,
        tariff: user.subscriptionTariff,
        expiresAt: user.subscriptionUnlimited ? null : user.subscriptionUntil,
        unlimited: user.subscriptionUnlimited || user.paymentStatus === "PAID",
      },
      hasPassword: Boolean(user.passwordHash),
    };
  }

  /** Onlayn buyurtmalar (Payme/Click) va qo'lda to'lov so'rovlari — yangilari tepada. */
  async paymentHistory(userId: string): Promise<PaymentHistoryItemDto[]> {
    const [orders, payments] = await Promise.all([
      this.prisma.order.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 }),
      this.prisma.payment.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 }),
    ]);
    const items: PaymentHistoryItemDto[] = [
      ...orders.map((o) => ({
        id: o.id,
        date: o.paidAt ?? o.createdAt,
        method: o.provider === "CLICK" ? ("click" as const) : ("payme" as const),
        amount: Math.round(o.amount / 100),
        status: o.status === "PAID" ? ("paid" as const) : o.status === "CANCELLED" ? ("cancelled" as const) : ("pending" as const),
        tariff: o.tariff,
      })),
      ...payments.map((p) => ({
        id: p.id,
        date: p.confirmedAt ?? p.createdAt,
        method: "manual" as const,
        amount: p.amount,
        status: p.status === "CONFIRMED" ? ("paid" as const) : p.status === "CANCELLED" ? ("cancelled" as const) : ("pending" as const),
        tariff: null,
      })),
    ];
    return items.sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 50);
  }
}

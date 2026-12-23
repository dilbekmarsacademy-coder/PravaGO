import { MockExamService } from "../mock-exam/mock-exam.service";
// v2 kabinet: bosh ekran hisoblagichlari, profil (faqat o'qish) va to'lov tarixi.
// Hammasi faqat joriy foydalanuvchining o'z ma'lumoti; obunasiz ham ochiq
// (pullik kontent — savollar, javoblar, videolar — bu yerda qaytmaydi).

import { Injectable } from "@nestjs/common";
import type { Prisma, Tariff } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { STUDENT_QUESTION_WHERE } from "../common/question-content";
import { computeCourseAccess } from "../access/access.service";
import { PUBLISHED_QUESTION_WHERE, distinctQuestions } from "../common/published-questions";
import { PUBLISHED_TICKET_WHERE } from "../common/tickets";

export { PUBLISHED_QUESTION_WHERE };

const TOTAL_CACHE_MS = 5 * 60 * 1000;

/** Bosh sahifa va meta matnlar uchun haqiqiy sonlar (ommaviy, keshlangan). */
export interface ContentStatsDto {
  /** "Biletlar" guruhidagi (TestGroup.isTickets) kamida bitta ko'rinadigan savoli bor nashr qilingan biletlar. */
  tickets: number;
  /** Saytdagi barcha chiqarilgan savollar, takrorlarsiz — kabinetdagi "Saytdagi savollar" bilan bir xil son. */
  totalQuestions: number;
}

export interface KabinetSummaryDto {
  savedCount: number;
  /** "Mening xato savollarim": yakunlangan imtihonlardagi xato va javobsiz savollar (takrorsiz). */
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
    const [tickets, totalQuestions] = await Promise.all([
      this.prisma.topic.count({ where: { ...PUBLISHED_TICKET_WHERE, questions: { some: STUDENT_QUESTION_WHERE } } }),
      this.totalQuestions(),
    ]);
    const value = { tickets, totalQuestions };
    this.stats = { value, at: Date.now() };
    return value;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly mockExam: MockExamService,
  ) {}

  private async totalQuestions(): Promise<number> {
    if (this.total && Date.now() - this.total.at < TOTAL_CACHE_MS) return this.total.value;
    const value = (await distinctQuestions(this.prisma, PUBLISHED_QUESTION_WHERE)).length;
    this.total = { value, at: Date.now() };
    return value;
  }

  async summary(userId: string): Promise<KabinetSummaryDto> {
    await this.mockExam.expireOverdue(userId);
    const [savedCount, totalQuestions, mistakesCount] = await Promise.all([
      this.prisma.savedQuestion.count({ where: { userId, question: { deletedAt: null } } }),
      this.totalQuestions(),
      this.mockExam.mistakesCount(userId),
    ]);
    return { savedCount, mistakesCount, totalQuestions };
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

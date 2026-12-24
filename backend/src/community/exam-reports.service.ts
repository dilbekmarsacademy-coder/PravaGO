import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../admin/audit.service";
import type { AdminUser } from "../admin/admin-request";
import { PrismaService } from "../prisma/prisma.service";
import { tashkentDayStart, tashkentToday } from "./tashkent-day";

export const EXAM_REPORT_DAILY_LIMIT = 10;
export const EXAM_REPORT_STATUSES = ["sent", "reviewing", "added", "rejected"] as const;
export type ExamReportStatus = (typeof EXAM_REPORT_STATUSES)[number];

export interface ExamReportInput {
  language: string;
  category: string;
  examDate: string;
  text: string;
  options: string[];
  correctIndex: number | null;
  comment?: string | null;
}

export interface ExamReportDto {
  id: string;
  language: string;
  category: string;
  examDate: string;
  text: string;
  options: string[];
  correctIndex: number | null;
  comment: string | null;
  status: ExamReportStatus;
  adminNote: string | null;
  createdAt: Date;
}

/** Boshqaruv belgilarini olib tashlaydi (yangi qatordan tashqari), bo'shliqlarni qisqartiradi. HTML saqlanadi, lekin hech qayerda HTML sifatida chiqarilmaydi. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
export function cleanUserText(s: string): string {
  return s.replace(/\r\n?/g, "\n").replace(CONTROL, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

type Row = Prisma.ExamReportedQuestionGetPayload<object>;

function toDto(r: Row): ExamReportDto {
  return {
    id: r.id,
    language: r.language,
    category: r.category,
    examDate: r.examDate.toISOString().slice(0, 10),
    text: r.text,
    options: Array.isArray(r.options) ? (r.options as string[]) : [],
    correctIndex: r.correctIndex,
    comment: r.comment,
    status: r.status as ExamReportStatus,
    adminNote: r.adminNote,
    createdAt: r.createdAt,
  };
}

@Injectable()
export class ExamReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(userId: string, input: ExamReportInput): Promise<ExamReportDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { registeredAt: true } });
    if (!user?.registeredAt) throw new ForbiddenException({ statusCode: 403, code: "NOT_REGISTERED", message: "Avval ro'yxatdan o'ting" });

    const text = cleanUserText(input.text);
    const options = input.options.map(cleanUserText);
    const comment = input.comment ? cleanUserText(input.comment) || null : null;
    if (text.length < 5) throw bad("EXAM_REPORT_TEXT", "Savol matnini to'liq yozing");
    if (options.length < 2 || options.length > 6 || options.some((o) => !o)) throw bad("EXAM_REPORT_OPTIONS", "2 tadan 6 tagacha variant kiriting");
    if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw bad("EXAM_REPORT_OPTIONS_DUPLICATE", "Variantlar takrorlanmasin");
    if (input.correctIndex !== null && (input.correctIndex < 0 || input.correctIndex >= options.length)) throw bad("EXAM_REPORT_CORRECT", "To'g'ri javobni tanlang");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.examDate) || Number.isNaN(Date.parse(`${input.examDate}T00:00:00Z`))) throw bad("EXAM_REPORT_DATE", "Sana noto'g'ri");
    if (input.examDate > tashkentToday()) throw bad("EXAM_REPORT_DATE_FUTURE", "Imtihon sanasi kelajakda bo'lishi mumkin emas");
    if (input.examDate < "2020-01-01") throw bad("EXAM_REPORT_DATE", "Sana noto'g'ri");

    // Kunlik limit (Toshkent kuni). Bir vaqtdagi so'rovlar uchun foydalanuvchi bo'yicha qulf.
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`exam-report:${userId}`}))`;
      const today = await tx.examReportedQuestion.count({ where: { userId, createdAt: { gte: tashkentDayStart() } } });
      if (today >= EXAM_REPORT_DAILY_LIMIT) {
        throw new HttpException({ statusCode: 429, code: "EXAM_REPORT_LIMIT", message: `Bir kunda ${EXAM_REPORT_DAILY_LIMIT} tagacha savol yuborish mumkin`, limit: EXAM_REPORT_DAILY_LIMIT }, HttpStatus.TOO_MANY_REQUESTS);
      }
      const row = await tx.examReportedQuestion.create({
        data: { userId, language: input.language, category: input.category, examDate: new Date(`${input.examDate}T00:00:00Z`), text, options, correctIndex: input.correctIndex, comment },
      });
      return toDto(row);
    });
  }

  async mine(userId: string): Promise<{ items: ExamReportDto[]; todayCount: number; dailyLimit: number }> {
    const [rows, todayCount] = await Promise.all([
      this.prisma.examReportedQuestion.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 200 }),
      this.prisma.examReportedQuestion.count({ where: { userId, createdAt: { gte: tashkentDayStart() } } }),
    ]);
    return { items: rows.map(toDto), todayCount, dailyLimit: EXAM_REPORT_DAILY_LIMIT };
  }

  // ---- Admin ----

  async adminList(filter: { status?: string; category?: string; language?: string; page?: number }) {
    const where: Prisma.ExamReportedQuestionWhereInput = {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.category ? { category: filter.category } : {}),
      ...(filter.language ? { language: filter.language } : {}),
    };
    const page = Math.max(1, filter.page ?? 1);
    const take = 30;
    const [rows, total, counts] = await Promise.all([
      this.prisma.examReportedQuestion.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * take,
        take,
        include: { user: { select: { id: true, firstName: true, lastName: true } } },
      }),
      this.prisma.examReportedQuestion.count({ where }),
      this.prisma.examReportedQuestion.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
    return {
      items: rows.map((r) => ({
        ...toDto(r),
        questionId: r.questionId,
        reviewedAt: r.reviewedAt,
        user: { id: r.user.id, name: [r.user.firstName, r.user.lastName].filter(Boolean).join(" ") || "—" },
      })),
      total,
      page,
      pageSize: take,
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Partial<Record<ExamReportStatus, number>>,
    };
  }

  async adminGet(id: string) {
    const r = await this.prisma.examReportedQuestion.findUnique({ where: { id } });
    if (!r) throw new NotFoundException();
    return { ...toDto(r), questionId: r.questionId };
  }

  async adminUpdate(admin: AdminUser, ip: string, id: string, input: { status: ExamReportStatus; adminNote?: string | null; questionId?: string | null }) {
    const before = await this.prisma.examReportedQuestion.findUnique({ where: { id } });
    if (!before) throw new NotFoundException();
    const adminNote = input.adminNote === undefined ? before.adminNote : input.adminNote ? cleanUserText(input.adminNote).slice(0, 500) || null : null;
    if (input.status === "rejected" && !adminNote) throw bad("EXAM_REPORT_REASON", "Rad etish sababini yozing");
    if (input.questionId) {
      const q = await this.prisma.question.findUnique({ where: { id: input.questionId }, select: { id: true } });
      if (!q) throw bad("EXAM_REPORT_QUESTION", "Savol topilmadi");
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.examReportedQuestion.update({
        where: { id },
        data: {
          status: input.status,
          adminNote,
          ...(input.questionId !== undefined ? { questionId: input.questionId } : {}),
          reviewedById: admin.id,
          reviewedAt: new Date(),
        },
      });
      await this.audit.log(admin, ip, { action: "exam_report.update", entityType: "exam_report", entityId: id, before: { status: before.status, adminNote: before.adminNote, questionId: before.questionId }, after: { status: row.status, adminNote: row.adminNote, questionId: row.questionId } }, tx);
      return { ...toDto(row), questionId: row.questionId };
    });
  }
}

function bad(code: string, message: string) {
  return new BadRequestException({ statusCode: 400, code, message });
}

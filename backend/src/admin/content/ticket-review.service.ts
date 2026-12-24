// Chiqarilgan biletlar ("Yangi testlar" → to'plam → test) savollarini ko'rib chiqish:
// variantlarni o'chirish (yumshoq — arxiv), tahrirlash, qo'shish, tartib va to'g'ri javob.
// Savol matni va rasm bu yerda o'zgarmaydi (ular uchun "Savol tahrirlash").
//
// Ma'lumot yaxlitligi:
//   • variant hech qachon qattiq o'chirilmaydi (common/option-archive.ts) — eski urinishlardagi
//     optionOrder/selectedOptionId va audit tarixi buzilmaydi; arxivdagilarni markaziy filtr yashiradi;
//   • o'quvchilarning ILGARI saqlangan natijalari (AnswerLog.correct, TopicTestAttempt ball, haftalik
//     arxiv) javob paytida yozilgan va qayta hisoblanmaydi; yangi javoblar yangi to'g'ri javob bo'yicha;
//   • to'g'ri javob (yoki uning matni) o'zgarsa — javob kalit so'zi tozalanadi ("Kalit so'zlar
//     yetishmaydi" ro'yxatiga tushadi), savol kalit so'zi saqlanadi; izoh "tekshirilmagan" bo'ladi
//     va admin "Izoh to'g'ri" bosmaguncha o'quvchiga chiqmaydi;
//   • har bir amal auditga yoziladi (kim, bilet, savol, oldingi/keyingi holat). "Bekor qilish" —
//     auditdagi oldingi holatdan, faqat savol shu tahrirdan keyin o'zgarmagan bo'lsa.

import { adminTopicTitle } from "../../common/tickets";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { archiveOptions } from "../../common/option-archive";
import { optionsRuMissing, planOptionEdit, type OptionEditItem, type OptionTexts } from "../../common/option-plan";
import { OPTION_ORDER } from "../../common/question-content";
import { PrismaService } from "../../prisma/prisma.service";
import type { AdminUser } from "../admin-request";
import { AuditService } from "../audit.service";
import { toEditable, type EditableQuestionDto } from "./question-editor.service";

export const TICKET_ACTIONS = {
  edit: "ticket.options_edited",
  undo: "ticket.options_undone",
  explanation: "ticket.explanation_confirmed",
} as const;

const COLLECTION = "collection";

const questionInclude = {
  options: { orderBy: OPTION_ORDER },
  keywords: true,
  topic: { select: { slug: true, kind: true } },
} satisfies Prisma.QuestionInclude;
type FullQuestion = Prisma.QuestionGetPayload<{ include: typeof questionInclude }>;

/** Savolning variantlar bilan bog'liq holati — audit va "bekor qilish" uchun (id'lar bilan). */
export interface TicketSnapshot {
  options: { id: string; text: string; textLatn: string | null; textRu: string | null; isCorrect: boolean }[];
  explanationApproved: boolean;
  ruNeedsReview: boolean;
  keyword: string;
  keywordRu: string | null;
  answerKeyword: { answerText: string | null; answerTextCyrl: string | null; answerTextRu: string | null; highlights: Prisma.JsonValue; needsReview: boolean } | null;
}

export interface TicketQuestionDto extends EditableQuestionDto {
  explanationApproved: boolean;
  /** Izoh bor, lekin tasdiqlanmagan — o'quvchiga ko'rinmaydi. */
  explanationHidden: boolean;
  /** Ruscha variantlardan biri bo'sh. */
  ruMissing: boolean;
  /** Savol kaliti bor, javob kaliti yo'q (masalan, javob o'zgargandan keyin tozalangan). */
  answerKeywordMissing: boolean;
  lastEdit: { action: string; at: Date; adminName: string | null } | null;
  canUndo: boolean;
}

export interface TicketDto {
  ticket: { id: string; slug: string; title: { uz: string; cyrl: string; ru: string }; published: boolean; groupName: string | null };
  items: TicketQuestionDto[];
}

/** Kalitlar tartibidan qat'i nazar solishtirish (jsonb kalitlarni qayta tartiblaydi). */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function snapshotOf(q: FullQuestion): TicketSnapshot {
  const k = q.keywords;
  return {
    options: q.options.map((o) => ({ id: o.id, text: o.text, textLatn: o.textLatn, textRu: o.textRu, isCorrect: o.isCorrect })),
    explanationApproved: q.explanationApproved,
    ruNeedsReview: q.ruNeedsReview,
    keyword: q.keyword,
    keywordRu: q.keywordRu,
    answerKeyword: k ? { answerText: k.answerText, answerTextCyrl: k.answerTextCyrl, answerTextRu: k.answerTextRu, highlights: k.highlights, needsReview: k.needsReview } : null,
  };
}

const hasExplanation = (q: Pick<FullQuestion, "explanation" | "explanationLatn" | "explanationRu">) => Boolean(q.explanation?.trim() || q.explanationLatn?.trim() || q.explanationRu?.trim());
const sameTexts = (a: OptionTexts, b: OptionTexts) => a.latn === b.latn && a.cyrl === b.cyrl && a.ru === b.ru;

interface AuditRow {
  id: string;
  action: string;
  createdAt: Date;
  after: Prisma.JsonValue;
  admin: { name: string } | null;
}

@Injectable()
export class TicketReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async findTicket(topicId: string) {
    const topic = await this.prisma.topic.findFirst({
      where: { id: topicId, kind: COLLECTION, deletedAt: null },
      select: { id: true, slug: true, title: true, titleCyrl: true, titleRu: true, published: true, group: { select: { name: true, isTickets: true } } },
    });
    if (!topic) throw new NotFoundException("Bilet topilmadi");
    return topic;
  }

  /** Savol aynan shu biletga tegishli, o'chirilmagan. */
  private async loadQuestion(topicId: string, questionId: string, db: Prisma.TransactionClient = this.prisma): Promise<FullQuestion> {
    const q = await db.question.findFirst({ where: { id: questionId, topicId, deletedAt: null, topic: { kind: COLLECTION, deletedAt: null } }, include: questionInclude });
    if (!q) throw new NotFoundException("Savol bu biletga tegishli emas yoki o'chirilgan");
    return q;
  }

  /** Har bir savol uchun eng oxirgi audit yozuvi (har qanday admin amali: tahrir, "Savol tahrirlash", bekor qilish...). */
  private async lastAudits(ids: string[]): Promise<Map<string, AuditRow>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.auditLog.findMany({
      where: { entityType: "question", entityId: { in: ids } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, action: true, createdAt: true, after: true, entityId: true, admin: { select: { name: true } } },
    });
    const out = new Map<string, AuditRow>();
    for (const r of rows) if (r.entityId && !out.has(r.entityId)) out.set(r.entityId, r);
    return out;
  }

  /** Bekor qilish mumkin: oxirgi amal — shu ekrandagi tahrir va savol undan keyin o'zgarmagan. */
  private undoable(q: FullQuestion, last: AuditRow | undefined): boolean {
    if (!last || last.action !== TICKET_ACTIONS.edit) return false;
    const after = (last.after ?? {}) as { snapshot?: unknown };
    return stable(after.snapshot) === stable(snapshotOf(q));
  }

  private toDto(q: FullQuestion, last: AuditRow | undefined): TicketQuestionDto {
    const e = toEditable(q);
    const k = q.keywords;
    const questionKw = Boolean(k && (k.questionText || k.questionTextCyrl));
    const answerKw = Boolean(k && (k.answerText || k.answerTextCyrl));
    return {
      ...e,
      explanationApproved: q.explanationApproved,
      explanationHidden: hasExplanation(q) && !q.explanationApproved,
      ruMissing: optionsRuMissing(e.options.map((o) => o.text)),
      answerKeywordMissing: questionKw && !answerKw,
      lastEdit: last ? { action: last.action, at: last.createdAt, adminName: last.admin?.name ?? null } : null,
      canUndo: this.undoable(q, last),
    };
  }

  private async questionDto(topicId: string, questionId: string): Promise<TicketQuestionDto> {
    const q = await this.loadQuestion(topicId, questionId);
    return this.toDto(q, (await this.lastAudits([q.id])).get(q.id));
  }

  /** Biletning hamma savollari (rasm, matn, variantlar, to'g'ri javob, izoh) — tartib bo'yicha. */
  async ticket(topicId: string): Promise<TicketDto> {
    const topic = await this.findTicket(topicId);
    const rows = await this.prisma.question.findMany({ where: { topicId, deletedAt: null }, orderBy: { order: "asc" }, include: questionInclude });
    const audits = await this.lastAudits(rows.map((r) => r.id));
    return {
      ticket: {
        id: topic.id,
        slug: topic.slug,
        title: adminTopicTitle(topic),
        published: topic.published,
        groupName: topic.group?.name ?? null,
      },
      items: rows.map((q) => this.toDto(q, audits.get(q.id))),
    };
  }

  private auditRef(topic: { id: string; slug: string; title: string }, q: FullQuestion) {
    return { ticket: { id: topic.id, slug: topic.slug, title: topic.title }, question: { id: q.id, order: q.order } };
  }

  /**
   * Variantlar va to'g'ri javob — bitta amalda. `expectedOptionIds` — admin ko'rgan variantlar
   * (tartib bilan): boshqa oynada o'zgargan bo'lsa 409 (eski ko'rinish ustidan yozilmaydi).
   */
  async editOptions(admin: AdminUser, ip: string, topicId: string, questionId: string, input: { options: OptionEditItem[]; correctIndex?: number; expectedOptionIds: string[] }): Promise<TicketQuestionDto> {
    const topic = await this.findTicket(topicId);
    await this.prisma.$transaction(async (tx) => {
      // Qator qulfi: parallel ikki tahrir bir-birini ko'rmay yozmasin.
      await tx.$executeRaw`SELECT 1 FROM "Question" WHERE "id" = ${questionId} FOR UPDATE`;
      const q = await this.loadQuestion(topicId, questionId, tx);
      if (stable(q.options.map((o) => o.id)) !== stable(input.expectedOptionIds)) {
        throw new ConflictException("Savol variantlari boshqa joyda o'zgargan — sahifani yangilab qayta urinib ko'ring");
      }
      const current = toEditable(q);
      const texts = current.options.map((o) => o.text);
      const plan = planOptionEdit(texts, current.correctIndex, input.options, input.correctIndex);
      if (plan.noop) return;
      if (plan.correctIndex === null) throw new BadRequestException("To'g'ri javobni tanlang — chiqarilgan savol javobsiz qolmaydi");

      // To'g'ri javob almashdimi yoki uning matni (biror tilda) o'zgardimi.
      const ci = plan.correctIndex;
      const oldCi = current.correctIndex;
      const sameCorrect = oldCi !== null && input.options[ci].from === oldCi && sameTexts(plan.next[ci], texts[oldCi]);
      const answerChanged = !sameCorrect;
      const before = snapshotOf(q);
      const now = new Date();

      const keptIds = new Set(input.options.flatMap((it) => (it.from === null || it.from === undefined ? [] : [q.options[it.from].id])));
      const removedIds = q.options.map((o) => o.id).filter((id) => !keptIds.has(id));
      await archiveOptions(tx, q.id, removedIds, admin.id, now);
      // UNIQUE(questionId, order): avval vaqtinchalik manfiy tartib.
      for (const [i, id] of [...keptIds].entries()) await tx.option.update({ where: { id }, data: { order: -1000 - i } });
      for (const [i, it] of input.options.entries()) {
        const t = plan.next[i];
        const fields = { order: i + 1, text: t.cyrl, textLatn: t.latn, textRu: t.ru || null, isCorrect: i === ci };
        if (it.from === null || it.from === undefined) await tx.option.create({ data: { questionId: q.id, ...fields } });
        else await tx.option.update({ where: { id: q.options[it.from].id }, data: fields });
      }

      const explanationHidden = (plan.optionsChanged || answerChanged) && hasExplanation(q) && q.explanationApproved;
      await tx.question.update({
        where: { id: q.id },
        data: {
          ...(explanationHidden ? { explanationApproved: false } : {}),
          ...(plan.optionsChanged && (plan.ruChanged || optionsRuMissing(plan.next)) ? { ruNeedsReview: true } : {}),
          // Eski kalit so'z eski javob matniga bog'langan — o'quvchiga noto'g'ri chip chiqmasin.
          ...(answerChanged ? { keyword: "", keywordRu: null } : {}),
        },
      });
      let keywordCleared = false;
      if (answerChanged && q.keywords && (q.keywords.answerText || q.keywords.answerTextCyrl || q.keywords.answerTextRu)) {
        const highlights = { ...((q.keywords.highlights ?? {}) as Record<string, unknown>) };
        delete highlights.answer;
        await tx.questionKeyword.update({
          where: { questionId: q.id },
          data: { answerText: null, answerTextCyrl: null, answerTextRu: null, highlights: highlights as Prisma.InputJsonValue, needsReview: true },
        });
        keywordCleared = true;
      }

      const fresh = await this.loadQuestion(topicId, questionId, tx);
      const ref = this.auditRef(topic, q);
      const correctText = (o: { textLatn: string | null; text: string } | undefined) => (o ? o.textLatn ?? o.text : null);
      await this.audit.log(
        admin,
        ip,
        {
          action: TICKET_ACTIONS.edit,
          entityType: "question",
          entityId: q.id,
          before: { ...ref, options: texts.map((t) => t.latn), correct: correctText(q.options.find((o) => o.isCorrect)), snapshot: before },
          after: {
            ...ref,
            options: plan.next.map((t) => t.latn),
            correct: plan.next[ci].latn,
            removed: plan.removed.map((i) => texts[i].latn),
            added: plan.added,
            answerChanged,
            keywordCleared,
            explanationHidden,
            snapshot: snapshotOf(fresh),
          },
        },
        tx,
      );
    });
    return this.questionDto(topicId, questionId);
  }

  /** "Izoh to'g'ri": admin izohni ko'rdi — yana o'quvchiga ko'rinadi. */
  async confirmExplanation(admin: AdminUser, ip: string, topicId: string, questionId: string): Promise<TicketQuestionDto> {
    const topic = await this.findTicket(topicId);
    const q = await this.loadQuestion(topicId, questionId);
    if (!hasExplanation(q)) throw new BadRequestException("Bu savolda izoh yo'q");
    if (!q.explanationApproved) {
      await this.prisma.$transaction(async (tx) => {
        await tx.question.update({ where: { id: q.id }, data: { explanationApproved: true } });
        await this.audit.log(admin, ip, { action: TICKET_ACTIONS.explanation, entityType: "question", entityId: q.id, before: { ...this.auditRef(topic, q), explanationApproved: false }, after: { ...this.auditRef(topic, q), explanationApproved: true } }, tx);
      });
    }
    return this.questionDto(topicId, questionId);
  }

  /**
   * Oxirgi tahrirni bekor qilish — auditdagi oldingi holatdan. Faqat oxirgi amal shu ekrandagi tahrir
   * bo'lsa va savol undan keyin o'zgarmagan bo'lsa. Tahrirda qo'shilgan variantlar arxivlanadi,
   * arxivlanganlari (o'sha id bilan) qaytariladi.
   */
  async undo(admin: AdminUser, ip: string, topicId: string, questionId: string): Promise<TicketQuestionDto> {
    const topic = await this.findTicket(topicId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "Question" WHERE "id" = ${questionId} FOR UPDATE`;
      const q = await this.loadQuestion(topicId, questionId, tx);
      const last = await tx.auditLog.findFirst({
        where: { entityType: "question", entityId: q.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, action: true, createdAt: true, before: true, after: true, admin: { select: { name: true } } },
      });
      if (!last || last.action !== TICKET_ACTIONS.edit) throw new ConflictException("Bekor qilinadigan tahrir yo'q (yoki undan keyin savol boshqa amal bilan o'zgargan)");
      if (!this.undoable(q, last)) throw new ConflictException("Savol shu tahrirdan keyin o'zgargan — bekor qilib bo'lmaydi");
      const prev = ((last.before ?? {}) as { snapshot?: TicketSnapshot }).snapshot;
      if (!prev?.options?.length) throw new ConflictException("Auditda oldingi holat yo'q — bekor qilib bo'lmaydi");

      const owned = await tx.option.findMany({ where: { questionId: q.id, id: { in: prev.options.map((o) => o.id) }, archivedAt: undefined }, select: { id: true } });
      if (owned.length !== prev.options.length) throw new ConflictException("Oldingi variantlar topilmadi — bekor qilib bo'lmaydi");
      const restoreIds = new Set(prev.options.map((o) => o.id));
      const before = snapshotOf(q);
      await archiveOptions(tx, q.id, q.options.map((o) => o.id).filter((id) => !restoreIds.has(id)), admin.id);
      for (const [i, o] of prev.options.entries()) await tx.option.update({ where: { id: o.id }, data: { order: -1000 - i } });
      for (const [i, o] of prev.options.entries()) {
        await tx.option.update({ where: { id: o.id }, data: { order: i + 1, text: o.text, textLatn: o.textLatn, textRu: o.textRu, isCorrect: o.isCorrect, archivedAt: null, archivedById: null } });
      }
      await tx.question.update({ where: { id: q.id }, data: { explanationApproved: prev.explanationApproved, ruNeedsReview: prev.ruNeedsReview, keyword: prev.keyword, keywordRu: prev.keywordRu } });
      if (prev.answerKeyword && q.keywords) {
        const k = prev.answerKeyword;
        await tx.questionKeyword.update({
          where: { questionId: q.id },
          data: { answerText: k.answerText, answerTextCyrl: k.answerTextCyrl, answerTextRu: k.answerTextRu, highlights: (k.highlights ?? {}) as Prisma.InputJsonValue, needsReview: k.needsReview },
        });
      }
      const fresh = await this.loadQuestion(topicId, questionId, tx);
      const ref = this.auditRef(topic, q);
      await this.audit.log(
        admin,
        ip,
        {
          action: TICKET_ACTIONS.undo,
          entityType: "question",
          entityId: q.id,
          before: { ...ref, undoneAuditId: last.id, options: before.options.map((o) => o.textLatn ?? o.text), snapshot: before },
          after: { ...ref, undoneAuditId: last.id, options: fresh.options.map((o) => o.textLatn ?? o.text), snapshot: snapshotOf(fresh) },
        },
        tx,
      );
    });
    return this.questionDto(topicId, questionId);
  }
}

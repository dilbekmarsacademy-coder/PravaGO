// AI import tekshiruvi: admin variantlar va to'g'ri javob ustidan to'liq nazorat.
// Fayl va AI qiymatlari faqat boshlang'ich taxmin — admin qarori ustun ("admin" manbasi).
// Sof funksiyalar (bazasiz): review.service va testlar ishlatadi.

import { BadRequestException } from "@nestjs/common";
import { optionsRuMissing, planOptionEdit, type OptionEditItem } from "../common/option-plan";
import type { QDraft, Texts } from "./types";

// Variantlar rejasi (validatsiya, uch til, javobni qayta topish) — umumiy: common/option-plan.ts
// (chiqarilgan biletlar tahriri ham shuni ishlatadi).
export { MAX_OPTIONS, MIN_OPTIONS, OPTION_MAX_LENGTH, resolveOptionText, type OptionEditItem, type OptionLang } from "../common/option-plan";

export interface OptionEditSummary {
  optionsChanged: boolean;
  correctChanged: boolean;
  /** To'g'ri javob o'chirildi — yangisi tanlanmaguncha tasdiqlash bloklanadi. */
  correctRemoved: boolean;
  removed: number[];
  added: number;
  before: { options: string[]; correctIndex: number | null; correctSource: string | null };
  after: { options: string[]; correctIndex: number | null; correctSource: string | null };
}

/** Birinchi admin aralashuvidan oldingi holat (fayl/AI qiymatlari) — kartada "fayldagi javob" uchun. */
export function snapshotOriginal(d: QDraft): void {
  if (d.original) return;
  d.original = {
    text: { ...d.text },
    options: d.options.map((o) => ({ ...o })),
    correctIndex: d.correctIndex,
    correctSource: d.correctSource === "admin" ? null : d.correctSource,
    correctBy: d.correctBy,
    aiDoubt: d.aiDoubt,
    aiReason: d.aiReason,
    confidence: d.confidence,
  };
}

/** Admin to'g'ri javobni tanladi: manba "admin", AI/fayl ogohlantirishlari yopiladi. */
export function setAdminAnswer(d: QDraft, index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= d.options.length) throw new BadRequestException("To'g'ri javob variantlar orasida bo'lishi kerak");
  snapshotOriginal(d);
  const prevText = d.correctIndex !== null ? d.options[d.correctIndex]?.latn : null;
  const changed = d.correctIndex !== index;
  d.correctIndex = index;
  d.correctSource = "admin";
  d.correctBy = null;
  d.aiDoubt = null;
  d.edited = true;
  if (prevText !== d.options[index].latn) markExplanationStale(d);
  return changed;
}

/** Variant/javob o'zgardi — AI (yoki fayl) izohi eskirgan bo'lishi mumkin: admin ko'rmaguncha o'quvchiga chiqmaydi. */
export function markExplanationStale(d: QDraft): void {
  if (d.explanation && (d.explanation.latn.trim() || d.explanation.cyrl.trim() || d.explanation.ru.trim())) d.explanationStale = true;
}

/** Admin tahrirlagan savol: "Fayldagi javoblarni tasdiqlash", AI tahlili va qayta qurish uni o'zgartirmaydi. */
export function hasAdminOverride(d: QDraft): boolean {
  return d.correctSource === "admin" || Boolean(d.optionsEdited);
}

/** Ruscha variantlardan biri bo'sh ("ruscha yo'q"). */
export function ruMissing(d: Pick<QDraft, "options">): boolean {
  return optionsRuMissing(d.options);
}

/**
 * Variantlar ro'yxatini almashtirish: o'chirish (bir nechtasi birdaniga), tahrirlash, qo'shish,
 * tartibni o'zgartirish va (ixtiyoriy) to'g'ri javobni tanlash — bitta amalda, uch til birga.
 * `correctIndex` berilmasa, eski to'g'ri javob yangi tartibda qayta topiladi; u o'chirilgan bo'lsa —
 * javob yo'q (tasdiqlash bloklanadi).
 */
export function applyOptionEdit(d: QDraft, items: OptionEditItem[], correctIndex?: number): OptionEditSummary {
  const plan = planOptionEdit(d.options, d.correctIndex, items, correctIndex);
  const before = { options: d.options.map((o) => o.latn), correctIndex: d.correctIndex, correctSource: d.correctSource };
  if (plan.noop) return { optionsChanged: false, correctChanged: false, correctRemoved: false, removed: [], added: 0, before, after: before };

  snapshotOriginal(d);
  d.options = plan.next;
  if (correctIndex !== undefined) {
    d.correctIndex = correctIndex;
    d.correctSource = "admin";
    d.correctBy = null;
    d.aiDoubt = null;
  } else if (plan.correctRemoved) {
    d.correctIndex = null;
    d.correctSource = null;
    d.correctBy = null;
    d.aiDoubt = null;
  } else {
    d.correctIndex = plan.correctIndex;
  }
  if (plan.optionsChanged) {
    d.optionsEdited = true;
    if (plan.ruChanged || ruMissing(d)) d.ruNeedsReview = true;
  }
  if (plan.optionsChanged || plan.correctChanged) markExplanationStale(d);
  d.edited = true;
  return {
    optionsChanged: plan.optionsChanged,
    correctChanged: plan.correctChanged,
    correctRemoved: plan.correctRemoved,
    removed: plan.removed,
    added: plan.added,
    before,
    after: { options: d.options.map((o) => o.latn), correctIndex: d.correctIndex, correctSource: d.correctSource },
  };
}

/** Kartada ko'rsatish uchun: fayldagi javob (birinchi admin tahriridan oldingi holatdan). */
export function fileAnswerOf(d: QDraft): { index: number | null; text: Texts | null; found: boolean } {
  const src = d.original ?? d;
  if (src.correctSource === "file" && src.correctIndex !== null) return { index: src.correctIndex, text: src.options[src.correctIndex] ?? null, found: true };
  return { index: null, text: null, found: false };
}

/** Qayta qurishda (rebuild) admin tahririni yangi qoralamaga bog'lash kaliti: fayl + asl savol matni. */
export function rebuildKey(fileId: string | null, d: Pick<QDraft, "text" | "script" | "original">): string {
  const t = (d.original?.text ?? d.text)[d.script] ?? "";
  return `${fileId ?? "-"}|${t.toLowerCase().replace(/\s+/g, " ").trim()}`;
}

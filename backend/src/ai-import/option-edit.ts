// AI import tekshiruvi: admin variantlar va to'g'ri javob ustidan to'liq nazorat.
// Fayl va AI qiymatlari faqat boshlang'ich taxmin — admin qarori ustun ("admin" manbasi).
// Sof funksiyalar (bazasiz): review.service va testlar ishlatadi.

import { BadRequestException } from "@nestjs/common";
import { cyrillicToLatin, latinToCyrillic } from "../common/translit";
import type { QDraft, Texts } from "./types";

/** Tizim ruxsat etgan variantlar soni (QuestionInputDto bilan bir xil). */
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;
export const OPTION_MAX_LENGTH = 4000;

export type OptionLang = "latn" | "cyrl" | "ru";

export interface OptionEditItem {
  /** Eski tartibdagi indeks (mavjud variant) yoki null (yangi variant). */
  from: number | null;
  text: Texts;
  /** Admin qaysi tilda yozdi: latn/cyrl — ikkinchi o'zbek yozuvi transliteratsiya qilinadi. */
  lang?: OptionLang;
}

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

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();
const sameTexts = (a: Texts, b: Texts) => a.latn === b.latn && a.cyrl === b.cyrl && a.ru === b.ru;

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

/**
 * Bitta variant matni: admin yozgan tildan qolgan o'zbek yozuvi transliteratsiya qilinadi.
 * O'zbekcha matn o'zgarib, ruschasi o'zgarmagan bo'lsa — eski ruscha eskirgan, bo'sh qoladi ("ruscha yo'q").
 */
export function resolveOptionText(item: OptionEditItem, base: Texts | null): Texts {
  const lang = item.lang;
  let latn = clean(item.text.latn);
  let cyrl = clean(item.text.cyrl);
  let ru = clean(item.text.ru);
  if (lang === "latn") cyrl = latinToCyrillic(latn);
  else if (lang === "cyrl") latn = cyrillicToLatin(cyrl);
  else if (!lang) {
    // Til ko'rsatilmagan: bitta o'zbek yozuvi bo'sh bo'lsa — ikkinchisidan.
    if (latn && !cyrl) cyrl = latinToCyrillic(latn);
    if (cyrl && !latn) latn = cyrillicToLatin(cyrl);
  }
  if (base && lang !== "ru" && (latn !== base.latn || cyrl !== base.cyrl) && ru === base.ru) ru = "";
  return { latn, cyrl, ru };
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
  return d.options.some((o) => !o.ru.trim());
}

/**
 * Variantlar ro'yxatini almashtirish: o'chirish (bir nechtasi birdaniga), tahrirlash, qo'shish,
 * tartibni o'zgartirish va (ixtiyoriy) to'g'ri javobni tanlash — bitta amalda, uch til birga.
 * `correctIndex` berilmasa, eski to'g'ri javob yangi tartibda qayta topiladi; u o'chirilgan bo'lsa —
 * javob yo'q (tasdiqlash bloklanadi).
 */
export function applyOptionEdit(d: QDraft, items: OptionEditItem[], correctIndex?: number): OptionEditSummary {
  if (items.length < MIN_OPTIONS) throw new BadRequestException(`Kamida ${MIN_OPTIONS} ta variant qolishi kerak`);
  if (items.length > MAX_OPTIONS) throw new BadRequestException(`Ko'pi bilan ${MAX_OPTIONS} ta variant`);
  const froms = items.flatMap((it) => (it.from === null || it.from === undefined ? [] : [it.from]));
  if (froms.some((f) => !Number.isInteger(f) || f < 0 || f >= d.options.length)) throw new BadRequestException("Variant topilmadi — sahifani yangilab qayta urinib ko'ring");
  if (new Set(froms).size !== froms.length) throw new BadRequestException("Variant takrorlangan");

  const next = items.map((it, i) => {
    const base = it.from === null || it.from === undefined ? null : d.options[it.from];
    const t = resolveOptionText(it, base);
    if (!t.latn || !t.cyrl) throw new BadRequestException(`${i + 1}-variant matni bo'sh bo'lmasligi kerak`);
    if (t.latn.length > OPTION_MAX_LENGTH || t.cyrl.length > OPTION_MAX_LENGTH || t.ru.length > OPTION_MAX_LENGTH) throw new BadRequestException(`${i + 1}-variant matni juda uzun`);
    return t;
  });
  const norm = next.map((t) => t.latn.toLowerCase());
  if (new Set(norm).size !== norm.length) throw new BadRequestException("Ikki variant matni bir xil");

  const before = { options: d.options.map((o) => o.latn), correctIndex: d.correctIndex, correctSource: d.correctSource };
  const optionsChanged = next.length !== d.options.length || items.some((it, i) => it.from !== i || !sameTexts(next[i], d.options[i]));
  const oldCorrect = d.correctIndex;
  const oldCorrectText = oldCorrect !== null ? d.options[oldCorrect]?.latn ?? null : null;
  const removed = d.options.map((_, i) => i).filter((i) => !froms.includes(i));
  const added = items.filter((it) => it.from === null || it.from === undefined).length;

  if (correctIndex !== undefined && (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= next.length)) {
    throw new BadRequestException("To'g'ri javob variantlar orasida bo'lishi kerak");
  }
  if (!optionsChanged && correctIndex === undefined) {
    return { optionsChanged: false, correctChanged: false, correctRemoved: false, removed: [], added: 0, before, after: before };
  }

  snapshotOriginal(d);
  const ruChanged = next.some((t, i) => {
    const f = items[i].from;
    return f === null || f === undefined || d.options[f].ru !== t.ru;
  });
  d.options = next;
  let correctRemoved = false;
  if (correctIndex !== undefined) {
    d.correctIndex = correctIndex;
    d.correctSource = "admin";
    d.correctBy = null;
    d.aiDoubt = null;
  } else if (oldCorrect !== null) {
    const idx = items.findIndex((it) => it.from === oldCorrect);
    if (idx >= 0) d.correctIndex = idx;
    else {
      d.correctIndex = null;
      d.correctSource = null;
      d.correctBy = null;
      d.aiDoubt = null;
      correctRemoved = true;
    }
  }
  if (optionsChanged) {
    d.optionsEdited = true;
    if (ruChanged || ruMissing(d)) d.ruNeedsReview = true;
  }
  const newCorrectText = d.correctIndex !== null ? d.options[d.correctIndex].latn : null;
  const correctChanged = newCorrectText !== oldCorrectText;
  if (optionsChanged || correctChanged) markExplanationStale(d);
  d.edited = true;
  return {
    optionsChanged,
    correctChanged,
    correctRemoved,
    removed,
    added,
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

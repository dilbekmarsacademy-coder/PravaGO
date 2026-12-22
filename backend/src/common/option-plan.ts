// Variantlarni tahrirlash rejasi — sof funksiyalar (bazasiz). Ikki joy bir xil qoidani ishlatadi:
//   • AI import tekshiruvi (ai-import/option-edit.ts — QDraft JSON);
//   • chiqarilgan biletlar (admin/content/ticket-review.service.ts — Question/Option jadvallari).
// Uch til birga: admin yozgan o'zbek yozuvidan ikkinchisi transliteratsiya qilinadi; o'zbekcha
// o'zgarib ruschasi o'zgarmasa — eski ruscha eskirgan, bo'sh qoladi ("ruscha yo'q").

import { BadRequestException } from "@nestjs/common";
import { cyrillicToLatin, latinToCyrillic } from "./translit";

/** Tizim ruxsat etgan variantlar soni (QuestionInputDto bilan bir xil). */
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;
export const OPTION_MAX_LENGTH = 4000;

export type OptionLang = "latn" | "cyrl" | "ru";
export interface OptionTexts {
  latn: string;
  cyrl: string;
  ru: string;
}

export interface OptionEditItem {
  /** Eski tartibdagi indeks (mavjud variant) yoki null (yangi variant). */
  from: number | null;
  text: OptionTexts;
  /** Admin qaysi tilda yozdi: latn/cyrl — ikkinchi o'zbek yozuvi transliteratsiya qilinadi. */
  lang?: OptionLang;
}

export interface OptionPlan {
  /** Hech narsa o'zgarmaydi (variantlar ham, javob ham). */
  noop: boolean;
  next: OptionTexts[];
  optionsChanged: boolean;
  /** Yangi tartibdagi to'g'ri javob (null — javob o'chirildi va yangisi tanlanmadi). */
  correctIndex: number | null;
  /** To'g'ri javob matni (lotin) o'zgardi — izoh va javob kalit so'zi eskirgan. */
  correctChanged: boolean;
  correctRemoved: boolean;
  /** Ruscha matnlardan biri o'zgardi yoki yangi variant qo'shildi. */
  ruChanged: boolean;
  removed: number[];
  added: number;
}

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();
const sameTexts = (a: OptionTexts, b: OptionTexts) => a.latn === b.latn && a.cyrl === b.cyrl && a.ru === b.ru;

/** Bitta variant matni (uch til). */
export function resolveOptionText(item: OptionEditItem, base: OptionTexts | null): OptionTexts {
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

/** Ruscha variantlardan biri bo'sh ("ruscha yo'q"). */
export function optionsRuMissing(options: OptionTexts[]): boolean {
  return options.some((o) => !o.ru.trim());
}

/**
 * Variantlar ro'yxatini almashtirish rejasi: o'chirish (bir nechtasi birdaniga), tahrirlash,
 * qo'shish, tartib va (ixtiyoriy) to'g'ri javob — bitta amalda. Validatsiya: 2–6 variant, bo'sh
 * matn yo'q, takror yo'q, indekslar to'g'ri. `correctIndex` berilmasa, eski to'g'ri javob yangi
 * tartibda qayta topiladi; u o'chirilgan bo'lsa — `correctIndex: null, correctRemoved: true`.
 */
export function planOptionEdit(current: OptionTexts[], currentCorrect: number | null, items: OptionEditItem[], correctIndex?: number): OptionPlan {
  if (items.length < MIN_OPTIONS) throw new BadRequestException(`Kamida ${MIN_OPTIONS} ta variant qolishi kerak`);
  if (items.length > MAX_OPTIONS) throw new BadRequestException(`Ko'pi bilan ${MAX_OPTIONS} ta variant`);
  const froms = items.flatMap((it) => (it.from === null || it.from === undefined ? [] : [it.from]));
  if (froms.some((f) => !Number.isInteger(f) || f < 0 || f >= current.length)) throw new BadRequestException("Variant topilmadi — sahifani yangilab qayta urinib ko'ring");
  if (new Set(froms).size !== froms.length) throw new BadRequestException("Variant takrorlangan");

  const next = items.map((it, i) => {
    const base = it.from === null || it.from === undefined ? null : current[it.from];
    const t = resolveOptionText(it, base);
    if (!t.latn || !t.cyrl) throw new BadRequestException(`${i + 1}-variant matni bo'sh bo'lmasligi kerak`);
    if (t.latn.length > OPTION_MAX_LENGTH || t.cyrl.length > OPTION_MAX_LENGTH || t.ru.length > OPTION_MAX_LENGTH) throw new BadRequestException(`${i + 1}-variant matni juda uzun`);
    return t;
  });
  const norm = next.map((t) => t.latn.toLowerCase());
  if (new Set(norm).size !== norm.length) throw new BadRequestException("Ikki variant matni bir xil");
  if (correctIndex !== undefined && (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= next.length)) {
    throw new BadRequestException("To'g'ri javob variantlar orasida bo'lishi kerak");
  }

  const optionsChanged = next.length !== current.length || items.some((it, i) => it.from !== i || !sameTexts(next[i], current[i]));
  const removed = current.map((_, i) => i).filter((i) => !froms.includes(i));
  const added = items.filter((it) => it.from === null || it.from === undefined).length;
  const oldCorrectText = currentCorrect !== null ? current[currentCorrect]?.latn ?? null : null;

  let resolved: number | null = currentCorrect;
  let correctRemoved = false;
  if (correctIndex !== undefined) resolved = correctIndex;
  else if (currentCorrect !== null) {
    const idx = items.findIndex((it) => it.from === currentCorrect);
    resolved = idx >= 0 ? idx : null;
    correctRemoved = idx < 0;
  }
  const newCorrectText = resolved !== null ? next[resolved].latn : null;
  const ruChanged = next.some((t, i) => {
    const f = items[i].from;
    return f === null || f === undefined || current[f].ru !== t.ru;
  });
  return {
    noop: !optionsChanged && correctIndex === undefined,
    next,
    optionsChanged,
    correctIndex: resolved,
    correctChanged: newCorrectText !== oldCorrectText,
    correctRemoved,
    ruChanged,
    removed,
    added,
  };
}

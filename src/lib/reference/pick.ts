// Rasmiy matnni tanlangan tilda olish. Avtomatik tarjima YO'Q:
// - uz-cyrl → kirill (rasmiy);  uz-latn → lex.uz lotin nusxasi, bo'lmasa kirilldan o'girish
//   (lotin/kirill o'girish ruxsat etilgan);
// - ru → lex.uz rus nusxasi; bo'lmasa rasmiy (o'zbek) matn + "bu til hali yo'q" belgisi.

import type { Locale } from "@/lib/i18n/dictionary";
import { cyrillicToLatin } from "@/lib/i18n/translit";
import type { RefLang, RefText } from "@/lib/api/reference";

export interface Picked {
  text: string;
  /** Tanlangan tilda matn yo'q — rasmiy tildagisi ko'rsatildi. */
  fallback: boolean;
}

export function pickText(text: RefText | undefined, locale: Locale): Picked {
  const t = text ?? {};
  if (locale === "uz-cyrl") return { text: t.cyrl ?? t.latn ?? "", fallback: !t.cyrl && !t.latn };
  if (locale === "uz-latn") {
    if (t.latn) return { text: t.latn, fallback: false };
    return { text: t.cyrl ? cyrillicToLatin(t.cyrl) : "", fallback: !t.cyrl };
  }
  if (t.ru) return { text: t.ru, fallback: false };
  return { text: t.cyrl ?? t.latn ?? "", fallback: true };
}

export const localeLang = (locale: Locale): RefLang => (locale === "ru" ? "ru" : locale === "uz-latn" ? "latn" : "cyrl");

/** Qidiruv uchun normallashtirish: kichik harf, lotin/kirill farqi yo'q, apostroflar bir xil. */
export function normalizeQuery(s: string): string {
  return cyrillicToLatin(s.toLowerCase())
    .toLowerCase()
    .replace(/[ʻʼ’‘`']/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Bir nechta til matnidan bittasida qidiruv so'zi bormi. */
export function matches(query: string, ...texts: (RefText | undefined)[]): boolean {
  const q = normalizeQuery(query);
  if (!q) return true;
  return texts.some((t) => t && Object.values(t).some((v) => v && normalizeQuery(v).includes(q)));
}

/** BHM baravari → so'm (butun so'mga yaxlitlab). */
export function bhmToSum(multiplier: number, bhmValue: number): number {
  return Math.round(multiplier * bhmValue);
}

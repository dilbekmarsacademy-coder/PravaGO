// "Admin siz uchun imtihonni ochdi" — uch tilda (sof funksiya, testlanadi).

import type { Locale } from "@/lib/i18n/dictionary";

const TEXTS: Record<Locale, { title: string; until: (d: string) => string; untilClosed: string; previous: (n: number) => string; previousHint: string }> = {
  "uz-latn": {
    title: "Admin siz uchun imtihonni ochdi",
    until: (d) => `Imtihon ${d} gacha ochiq. Boshlangan urinishni muddat tugasa ham oxirigacha yechishingiz mumkin.`,
    untilClosed: "Imtihon admin yopgunicha ochiq.",
    previous: (n) => `Oldingi urinishlar: ${n} ta`,
    previousHint: "Admin urinishlarni yangilagan — bular yangi hisobga va o'rtachaga kirmaydi.",
  },
  "uz-cyrl": {
    title: "Админ сиз учун имтиҳонни очди",
    until: (d) => `Имтиҳон ${d} гача очиқ. Бошланган уринишни муддат тугаса ҳам охиригача ечишингиз мумкин.`,
    untilClosed: "Имтиҳон админ ёпгунича очиқ.",
    previous: (n) => `Олдинги уринишлар: ${n} та`,
    previousHint: "Админ уринишларни янгилаган — булар янги ҳисобга ва ўртачага кирмайди.",
  },
  ru: {
    title: "Администратор открыл для вас экзамен",
    until: (d) => `Экзамен открыт до ${d}. Начатую попытку можно завершить, даже если срок истечёт.`,
    untilClosed: "Экзамен открыт, пока администратор его не закроет.",
    previous: (n) => `Предыдущие попытки: ${n}`,
    previousHint: "Администратор обновил попытки — эти не входят в новый счёт и средний балл.",
  },
};

export function grantTexts(locale: Locale) {
  return TEXTS[locale] ?? TEXTS["uz-latn"];
}

/** Ochiq-yopiq matni: muddatli yoki "admin yopgunicha". */
export function grantLine(locale: Locale, expiresAt: string | null, format: (iso: string) => string): string {
  const t = grantTexts(locale);
  return expiresAt ? t.until(format(expiresAt)) : t.untilClosed;
}

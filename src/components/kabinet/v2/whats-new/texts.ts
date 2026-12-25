import type { Locale } from "@/lib/i18n/dictionary";

// Faqat oyna bilan birga yuklanadi (asosiy lug'at og'irlashmasin).
export interface WhatsNewTexts {
  title: string;
  desc: string;
  items: [string, string, string, string];
  button: string;
  close: string;
}

export const WHATS_NEW_TEXTS: Record<Locale, WhatsNewTexts> = {
  "uz-latn": {
    title: "PravaIshonch yangilandi!",
    desc: "Akkauntingiz va natijalaringiz joyida. Endi hammasi qulayroq.",
    items: ["30 ta savollik imtihon: 30 daqiqa, birinchisi bepul", "Natijalar va xato savollar bir joyda", "Qoidalar va yo'l belgilari", "\"Bilimlar jangi\" reytingi"],
    button: "Yangi ko'rinishni ochish",
    close: "Yopish",
  },
  "uz-cyrl": {
    title: "PravaIshonch янгиланди!",
    desc: "Аккаунтингиз ва натижаларингиз жойида. Энди ҳаммаси қулайроқ.",
    items: ["30 та саволлик имтиҳон: 30 дақиқа, биринчиси бепул", "Натижалар ва хато саволлар бир жойда", "Қоидалар ва йўл белгилари", "\"Билимлар жанги\" рейтинги"],
    button: "Янги кўринишни очиш",
    close: "Ёпиш",
  },
  ru: {
    title: "PravaIshonch обновился!",
    desc: "Ваш аккаунт и результаты на месте. Теперь всё удобнее.",
    items: ["Экзамен на 30 вопросов: 30 минут, первый бесплатно", "Результаты и ошибки в одном месте", "Правила и дорожные знаки", "Рейтинг «Битва знаний»"],
    button: "Открыть новый вид",
    close: "Закрыть",
  },
};

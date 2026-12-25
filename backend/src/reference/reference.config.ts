/**
 * "Qoidalar va belgilar" bo'limi sozlamalari.
 *
 * BHM (bazaviy hisoblash miqdori) — bitta joyda. So'mdagi jarima miqdori shundan hisoblanadi.
 * Yangi farmon chiqsa, faqat shu obyekt yangilanadi (qiymat, kuchga kirgan sana, lex.uz manbasi).
 */
export const BHM = {
  /** So'm. */
  value: 440_000,
  /** Kuchga kirgan sana (YYYY-MM-DD). */
  since: "2026-09-01",
  source: {
    title: "Prezident farmoni PF-115-son, 23.06.2026 — 3-band (b)(ii)",
    url: "https://lex.uz/uz/docs/8283656",
  },
} as const;

/**
 * Ko'p uchraydigan qoidabuzarliklar — jarimalar ro'yxatining tepasida.
 * Bu tanlov qonundan emas — mijoz tekshiruvi kerak (`needsReview`).
 */
export const POPULAR_FINE_ARTICLES = ["128³", "128⁴", "128¹", "128⁶", "128⁹", "135¹", "131", "138"] as const;

/**
 * Tayyor bo'lmagan tablar yashirin (sinov saytida — `STAGING=true` — ko'rinadi):
 * - jarimalar — `REFERENCE_FINES_ENABLED=true` ochadi (70 qism 2026-12-25 da lex.uz bilan uch tilda solishtirildi);
 * - belgilar — lex.uz da har bir belgining alohida rasmi yo'q, faqat umumiy jadvallar
 *   (`REFERENCE_SIGNS_ENABLED=true` ochadi).
 */
export function tabEnabled(tab: "fines" | "signs", env: NodeJS.ProcessEnv = process.env): boolean {
  const key = tab === "fines" ? "REFERENCE_FINES_ENABLED" : "REFERENCE_SIGNS_ENABLED";
  return env[key] === "true" || env.STAGING === "true";
}

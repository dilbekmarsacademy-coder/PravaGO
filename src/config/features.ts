// Feature flag'lar (.env, build vaqtida o'rnatiladi). Faqat aniq "true" yoqadi.

/**
 * Sinov sayti (staging): tepada "SINOV SAYTI" yozuvi, qidiruv tizimlari uchun noindex,
 * onlayn to'lov majburan o'chiq. Backend'da mos bayroq — STAGING=true.
 */
export const STAGING = process.env.NEXT_PUBLIC_STAGING === "true";

/** Onlayn to'lov (Payme, Click, keyinroq Uzum Bank) ulanganmi: "Sotib olish" tugmasi va to'lov logolari. Sinov saytida doim o'chiq. */
export const PAYMENTS_ENABLED = !STAGING && process.env.NEXT_PUBLIC_PAYMENTS_ENABLED === "true";


/**
 * Ro'yxatdan o'tishda telefon SMS-kod bilan tasdiqlanadimi. Vaqtincha o'chiq:
 * OtpStep o'tkazib yuboriladi (kodi saqlangan). Backend: SMS_VERIFICATION_ENABLED.
 */
export const SMS_VERIFICATION_ENABLED = process.env.NEXT_PUBLIC_SMS_VERIFICATION_ENABLED === "true";

/**
 * Telegram bot (@pravaishonch_bot) tayyormi: kirish oynasidagi "Telegram orqali
 * tiklash" va "Telegram bot orqali oson ro'yxatdan o'ting" tugmalari. Bot ishga
 * tushguncha yopiq.
 */
export const TELEGRAM_BOT_ENABLED = process.env.NEXT_PUBLIC_TELEGRAM_BOT_ENABLED === "true";

/**
 * "Sayt yangilandi" oynasi (kabinet bosh sahifasi): eski akkauntlarga, har qurilmada bir
 * marta, 2027-01-10 gacha. Shu bayroq o'chiq bo'lsa hech kimga chiqmaydi. Qoidalar — lib/whats-new.ts.
 */
export const WHATS_NEW_ENABLED = process.env.NEXT_PUBLIC_WHATS_NEW_ENABLED === "true";

/**
 * v2 kabinet: hali tayyor bo'lmagan bo'limlar (imtihon simulyatsiyasi, natijalar,
 * xatolar, qoidalar, imtihonda tushgan savollar, referal, bilimlar jangi). O'chiq
 * bo'lsa menyuda umuman ko'rinmaydi — ishlamaydigan tugma chiqmaydi.
 */
export const V2_UPCOMING_SECTIONS = process.env.NEXT_PUBLIC_V2_UPCOMING_SECTIONS === "true";

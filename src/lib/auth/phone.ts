// O'zbekiston raqami uchun kiritish maskasi: "+998 XX XXX XX XX".
// Kiritilgan matndan faqat 9 ta raqam (998 dan keyingi) saqlanadi.

export const PHONE_DIGITS = 9;

/** 9 tagacha raqam → "+998 90 123 45 67" (to'liq bo'lmasa ham guruhlab). */
export function formatPhoneDigits(digits: string): string {
  const groups = [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 7), digits.slice(7, 9)].filter(Boolean);
  return groups.length ? `+998 ${groups.join(" ")}` : "+998";
}

/** Kiritilgan yoki qo'yilgan matndan raqamlar: boshidagi 998 (va +) olib tashlanadi. */
export function extractDigits(rawValue: string): string {
  let digits = rawValue.replace(/\D/g, "");
  if (digits.startsWith("998") && digits.length > PHONE_DIGITS) digits = digits.slice(3);
  else if (digits.startsWith("998") && rawValue.trim().startsWith("+")) digits = digits.slice(3);
  return digits.slice(0, PHONE_DIGITS);
}

export function isPhoneComplete(digits: string): boolean {
  return /^\d{9}$/.test(digits);
}

/** Server uchun: "+998901234567". */
export function toE164(digits: string): string {
  return `+998${digits}`;
}

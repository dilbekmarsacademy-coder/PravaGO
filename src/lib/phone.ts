// Telefon raqamini ko'rsatish — butun sayt (bosh sahifa, kabinet, admin) uchun YAGONA funksiya.
// Kiritish maskasi alohida: src/lib/auth/phone.ts (formatPhoneDigits).

/**
 * "+998901234567", "998901234567", "901234567" yoki allaqachon formatlangan
 * "+998 90 123 45 67" → "+998 90 123 45 67". O'zbek raqami bo'lmasa — o'zgarishsiz.
 */
export function formatPhone(phone: string | null | undefined, empty = "—"): string {
  if (!phone?.trim()) return empty;
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("998")) digits = digits.slice(3);
  if (digits.length !== 9) return phone.trim();
  return `+998 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)}`;
}

import { randomInt } from "crypto";

// Foydalanuvchi paroli qoidasi (telefon + parol bilan kirish, v2).
// Kamida 8 belgi, kamida bitta katta va bitta kichik harf (har qanday alifbo) va raqam.

export const PASSWORD_MIN_LENGTH = 8;
/** argon2 uzun parolni ham qabul qiladi; juda uzun tana bilan serverni band qilmaslik uchun chegara. */
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordProblem = "too_short" | "too_long" | "no_upper" | "no_lower" | "no_digit";

/** Parol qoidaga mos bo'lsa bo'sh ro'yxat. Parolning o'zi hech qayerga yozilmaydi. */
export function passwordProblems(password: string): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH) problems.push("too_short");
  if (length > PASSWORD_MAX_LENGTH) problems.push("too_long");
  if (!/\p{Lu}/u.test(password)) problems.push("no_upper");
  if (!/\p{Ll}/u.test(password)) problems.push("no_lower");
  if (!/\p{Nd}/u.test(password)) problems.push("no_digit");
  return problems;
}

// Admin beradigan vaqtinchalik parol: o'xshash belgilarsiz (0/O/o, 1/l/I/i), har doim qoidaga mos.
const TEMP_UPPER = "ABCDEFGHJKMNPQRSTUVWXYZ";
const TEMP_LOWER = "abcdefghjkmnpqrstuvwxyz";
const TEMP_DIGITS = "23456789";
export const TEMP_PASSWORD_LENGTH = 10;

export function generateTemporaryPassword(length = TEMP_PASSWORD_LENGTH): string {
  const all = TEMP_UPPER + TEMP_LOWER + TEMP_DIGITS;
  const pick = (alphabet: string) => alphabet[randomInt(alphabet.length)];
  const chars = [pick(TEMP_UPPER), pick(TEMP_LOWER), pick(TEMP_DIGITS)];
  while (chars.length < Math.max(length, PASSWORD_MIN_LENGTH)) chars.push(pick(all));
  // Fisher–Yates: majburiy belgilar har doim boshida turmasin.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

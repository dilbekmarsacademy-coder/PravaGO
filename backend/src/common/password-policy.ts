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

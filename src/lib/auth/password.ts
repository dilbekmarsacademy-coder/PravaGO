// Parol qoidasi — backend `common/password-policy.ts` bilan bir xil
// (server baribir o'zi tekshiradi; bu yerda faqat jonli belgilash uchun).

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordRule = "length" | "upper" | "lower" | "digit";
export const PASSWORD_RULES: readonly PasswordRule[] = ["length", "upper", "lower", "digit"];

/** Har bir qoida bajarilganmi (ro'yxatdagi belgilar uchun). */
export function passwordChecks(password: string): Record<PasswordRule, boolean> {
  const length = [...password].length;
  return {
    length: length >= PASSWORD_MIN_LENGTH && length <= PASSWORD_MAX_LENGTH,
    upper: /\p{Lu}/u.test(password),
    lower: /\p{Ll}/u.test(password),
    digit: /\p{Nd}/u.test(password),
  };
}

export function isPasswordValid(password: string): boolean {
  return Object.values(passwordChecks(password)).every(Boolean);
}

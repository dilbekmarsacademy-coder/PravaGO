import { describe, expect, it } from "vitest";
import { extractDigits, formatPhoneDigits, isPhoneComplete, toE164 } from "./phone";
import { isPasswordValid, passwordChecks } from "./password";

describe("telefon maskasi", () => {
  it("raqamlarni guruhlaydi", () => {
    expect(formatPhoneDigits("")).toBe("+998");
    expect(formatPhoneDigits("90")).toBe("+998 90");
    expect(formatPhoneDigits("901234567")).toBe("+998 90 123 45 67");
  });
  it("kiritilgan va qo'yilgan matndan 9 ta raqam oladi", () => {
    expect(extractDigits("+998 90 123 45 67")).toBe("901234567");
    expect(extractDigits("998901234567")).toBe("901234567");
    expect(extractDigits("90 123-45-67")).toBe("901234567");
    expect(extractDigits("9012345678999")).toBe("901234567");
    // Maskadagi "+998" o'zi qayta kiritilganda raqam qo'shilmaydi.
    expect(extractDigits("+998")).toBe("");
    expect(extractDigits("+998 9")).toBe("9");
    // 998 bilan boshlanuvchi mahalliy raqam (masalan 99 812…) yo'qolmaydi.
    expect(extractDigits("998123")).toBe("998123");
  });
  it("to'liqlik va E.164", () => {
    expect(isPhoneComplete("90123456")).toBe(false);
    expect(isPhoneComplete("901234567")).toBe(true);
    expect(toE164("901234567")).toBe("+998901234567");
  });
});

describe("parol qoidasi", () => {
  it("har bir talabni alohida belgilaydi", () => {
    expect(passwordChecks("")).toEqual({ length: false, upper: false, lower: false, digit: false });
    expect(passwordChecks("abcdefgh")).toEqual({ length: true, upper: false, lower: true, digit: false });
    expect(passwordChecks("Abcdefg1")).toEqual({ length: true, upper: true, lower: true, digit: true });
  });
  it("kirill harflari ham hisoblanadi", () => {
    expect(isPasswordValid("Паролъ123")).toBe(true);
  });
  it("juda uzun parol rad etiladi", () => {
    expect(isPasswordValid(`Aa1${"x".repeat(126)}`)).toBe(false);
    expect(isPasswordValid(`Aa1${"x".repeat(125)}`)).toBe(true);
  });
});

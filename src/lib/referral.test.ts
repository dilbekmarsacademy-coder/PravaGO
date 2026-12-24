import { beforeEach, describe, expect, it, vi } from "vitest";
import { botRegisterUrl, clearReferralCode, normalizeReferralCode, readReferralCode, referralLink, saveReferralCode } from "./referral";

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 };
}

describe("referal kodi", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
    vi.useRealTimers();
  });

  it("faqat to'g'ri formatdagi kod qabul qilinadi (kichik harf katta qilinadi)", () => {
    expect(normalizeReferralCode(" abcd2345 ")).toBe("ABCD2345");
    expect(normalizeReferralCode("ABCD0123")).toBeNull(); // 0 va 1 alifboda yo'q
    expect(normalizeReferralCode("<script>")).toBeNull();
    expect(normalizeReferralCode(null)).toBeNull();
  });

  it("birinchi taklif saqlanadi, keyingisi almashtirmaydi; tozalash ishlaydi", () => {
    saveReferralCode("ABCD2345");
    saveReferralCode("ZZZZ9999");
    expect(readReferralCode()).toBe("ABCD2345");
    clearReferralCode();
    expect(readReferralCode()).toBeNull();
  });

  it("30 kundan eski kod unutiladi", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    saveReferralCode("ABCD2345");
    vi.setSystemTime(new Date("2026-02-15T00:00:00Z"));
    expect(readReferralCode()).toBeNull();
  });

  it("havola", () => {
    expect(referralLink("https://www.pravaishonch.uz/", "ABCD2345")).toBe("https://www.pravaishonch.uz/?ref=ABCD2345");
  });
});

describe("botRegisterUrl", () => {
  it("kod bo'lsa start parametriga qo'shiladi", () => {
    expect(botRegisterUrl("https://t.me/bot?start=register", "ABCDEFGH")).toBe("https://t.me/bot?start=register-ABCDEFGH");
    expect(botRegisterUrl("https://t.me/bot?start=register", null)).toBe("https://t.me/bot?start=register");
  });
});

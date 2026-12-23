import { describe, expect, it } from "vitest";
import { ruPlural, validCounts } from "./content-stats";
import { uzLatn } from "./i18n/locales/uz-latn";
import { uzCyrl } from "./i18n/locales/uz-cyrl";
import { ru } from "./i18n/locales/ru";

const counts = { tickets: 63, totalQuestions: 2472 };

describe("kontent sonlari", () => {
  it("faqat to'liq musbat sonlar qabul qilinadi", () => {
    expect(validCounts(counts)).toEqual(counts);
    expect(validCounts({ ...counts, tickets: 0 })).toBeNull();
    expect(validCounts({ tickets: 63 })).toBeNull();
    expect(validCounts(null)).toBeNull();
    expect(validCounts({ ...counts, totalQuestions: "2472" })).toBeNull();
  });
  it("ruscha ko'plik", () => {
    expect([1, 2, 5, 11, 21, 63, 1260].map((n) => ruPlural(n, "билет", "билета", "билетов"))).toEqual(["билет", "билета", "билетов", "билетов", "билет", "билета", "билетов"]);
  });
  it("matnlar son bilan va sonsiz; qo'lda yozilgan 63 / 1 260 qolmagan", () => {
    for (const dict of [uzLatn, uzCyrl, ru]) {
      expect(dict.hero.subtitle(counts)).toContain("63");
      // Savollar soni — barcha chiqarilgan savollar (takrorsiz), bilet savollari emas.
      expect(dict.hero.subtitle(counts)).toContain("2\u00A0472");
      expect(dict.finalCta.desc(counts)).toContain("63");
      for (const text of [dict.hero.subtitle(null), dict.finalCta.desc(null), ...dict.productPreview.checklist(null)]) {
        expect(text).not.toMatch(/\d{2,}/);
      }
      expect(JSON.stringify(dict)).not.toMatch(/\b63\b|1 260/);
    }
  });
});

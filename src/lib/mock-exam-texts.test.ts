import { describe, expect, it } from "vitest";
import { ru } from "./i18n/locales/ru";
import { uzCyrl } from "./i18n/locales/uz-cyrl";
import { uzLatn } from "./i18n/locales/uz-latn";

// Imtihon matnlari: uch tilda shartlar sozlamalardan quriladi va hech bir matn
// skrinshotdan to'liq himoyani va'da qilmaydi.

const locales = { uzLatn, uzCyrl, ru };
const settings = { questions: 30, minutes: 30, passCorrect: 27 };

describe("imtihon matnlari", () => {
  for (const [name, dict] of Object.entries(locales)) {
    it(`${name}: shartlarda savollar soni, vaqt va o'tish chegarasi bor`, () => {
      const rules = dict.kv2.mockExam.rules(settings).join(" ");
      expect(rules).toContain("30");
      expect(rules).toContain("27");
      expect(dict.kv2.mockExam.finishUnanswered(3)).toContain("3");
      expect(dict.kv2.mistakes.noExam.length).toBeGreaterThan(0);
      expect(dict.kv2.results.empty.length).toBeGreaterThan(0);
    });

    it(`${name}: skrinshotdan himoya va'da qilinmaydi`, () => {
      const all = JSON.stringify({ m: dict.kv2.mockExam, r: dict.kv2.results, x: dict.kv2.mistakes }, (_k, v) => (typeof v === "function" ? String(v) : v)).toLowerCase();
      for (const word of ["skrinshot", "скриншот", "screenshot", "снимок экрана"]) expect(all).not.toContain(word);
    });
  }

  it("rus tilida son bilan kelishuv", () => {
    expect(ru.kv2.mistakes.count(1)).toBe("1 вопрос");
    expect(ru.kv2.mistakes.count(3)).toBe("3 вопроса");
    expect(ru.kv2.mistakes.count(11)).toBe("11 вопросов");
  });
});

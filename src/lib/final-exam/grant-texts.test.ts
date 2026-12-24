import { describe, expect, it } from "vitest";
import { grantLine, grantTexts } from "./grant-texts";

describe("grant-texts", () => {
  it("uch tilda sarlavha va muddat", () => {
    expect(grantTexts("uz-latn").title).toBe("Admin siz uchun imtihonni ochdi");
    expect(grantTexts("uz-cyrl").title).toMatch(/Админ/);
    expect(grantTexts("ru").title).toMatch(/Администратор/);
    expect(grantLine("uz-latn", "2027-01-01T10:00:00Z", () => "01.01.2027 15:00")).toContain("01.01.2027 15:00 gacha");
    expect(grantLine("ru", null, String)).toMatch(/пока администратор/);
  });
});

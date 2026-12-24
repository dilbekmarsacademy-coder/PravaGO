import { describe, expect, it } from "vitest";
import { detectUzScript } from "./detect-script";

describe("detectUzScript", () => {
  it("kirill va lotin matnni ajratadi", () => {
    expect(detectUzScript("Чорраҳада ким биринчи ўтади?")).toBe("cyrl");
    expect(detectUzScript("Chorrahada kim birinchi o'tadi?")).toBe("latn");
  });
  it("variantlar bilan birga ko'pchilik bo'yicha; raqam va belgilar hisobga olinmaydi", () => {
    expect(detectUzScript("Qaysi belgi? (B toifa)", "Тўхташ", "Ўтиш", "Бурилиш")).toBe("cyrl");
    expect(detectUzScript("60 km/soat", "90", "110")).toBe("latn");
    expect(detectUzScript("123 — ?", "")).toBeNull();
  });
});

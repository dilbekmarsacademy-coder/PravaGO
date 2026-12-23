import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Olovrang tugmalar (bitta umumiy uslub: --brand / --brand-2 fonida --brand-foreground matn)
// ikkala rejimda ham to'q matnli va WCAG AA (≥ 4.5:1) kontrastga ega bo'lishi kerak.
const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf("\n}", start));
}

// `.dark` qayta yozmagan o'zgaruvchi `:root`dan meros qoladi.
function variable(body: string, name: string): string {
  const re = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`);
  const m = re.exec(body) ?? re.exec(block(":root"));
  expect(m, name).not.toBeNull();
  return m![1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("olovrang tugmalar kontrasti", () => {
  for (const selector of [":root", ".dark"]) {
    it(`${selector}: matn to'q va ikkala olovrang fonida ≥ 4.5:1`, () => {
      const body = block(selector);
      const fg = variable(body, "brand-foreground");
      expect(luminance(fg)).toBeLessThan(0.05);
      for (const bg of ["brand", "brand-2"]) {
        expect(contrast(fg, variable(body, bg)), `${bg} / brand-foreground`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it("oq matn olovrang fonida AA dan o'tmaydi (shuning uchun to'q)", () => {
    expect(contrast("#ffffff", variable(block(":root"), "brand"))).toBeLessThan(4.5);
  });
});

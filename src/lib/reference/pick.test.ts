import { describe, expect, it } from "vitest";
import { bhmToSum, matches, pickText } from "./pick";

describe("pickText — rasmiy matn tanlash (avtomatik tarjimasiz)", () => {
  const full = { cyrl: "Йўл белгиси", latn: "Yo'l belgisi", ru: "Дорожный знак" };
  it("har til o'z nusxasini oladi", () => {
    expect(pickText(full, "uz-cyrl")).toEqual({ text: "Йўл белгиси", fallback: false });
    expect(pickText(full, "uz-latn")).toEqual({ text: "Yo'l belgisi", fallback: false });
    expect(pickText(full, "ru")).toEqual({ text: "Дорожный знак", fallback: false });
  });
  it("lotin nusxasi yo'q — kirilldan o'giriladi (tarjima emas)", () => {
    const r = pickText({ cyrl: "Йўл" }, "uz-latn");
    expect(r.fallback).toBe(false);
    expect(r.text.toLowerCase()).toContain("yo");
  });
  it("rus nusxasi yo'q — rasmiy matn va 'til hali yo'q' belgisi", () => {
    expect(pickText({ cyrl: "Йўл" }, "ru")).toEqual({ text: "Йўл", fallback: true });
  });
});

describe("qidiruv va BHM", () => {
  it("lotin so'rov kirill matnni topadi", () => {
    expect(matches("tezligi", { cyrl: "ҳаракат тезлигини ошириб юбориши" })).toBe(true);
    expect(matches("svetofor", { cyrl: "тезлик" })).toBe(false);
  });
  it("so'm BHM dan hisoblanadi", () => {
    expect(bhmToSum(3, 440_000)).toBe(1_320_000);
    expect(bhmToSum(0.3333, 440_000)).toBe(146_652);
  });
});

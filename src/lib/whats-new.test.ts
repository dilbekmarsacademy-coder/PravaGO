import { afterEach, describe, expect, it, vi } from "vitest";
import { WHATS_NEW_UNTIL, hasSeenWhatsNew, isWhatsNewReplay, markWhatsNewSeen, shouldShowWhatsNew } from "./whats-new";

const now = Date.parse("2026-12-26T10:00:00+05:00");
const base = { enabled: true, registeredAt: "2026-11-01T10:00:00.000Z", now, seen: false };

describe("shouldShowWhatsNew", () => {
  it("eski akkauntga bir marta", () => {
    expect(shouldShowWhatsNew(base)).toBe(true);
    expect(shouldShowWhatsNew({ ...base, seen: true })).toBe(false);
  });
  it("chegara: 2026-12-25 01:00 (Toshkent) dan oldin", () => {
    expect(shouldShowWhatsNew({ ...base, registeredAt: "2026-12-24T19:59:59.999Z" })).toBe(true);
    expect(shouldShowWhatsNew({ ...base, registeredAt: "2026-12-24T20:00:00.000Z" })).toBe(false);
  });
  it("2027-01-10 dan keyin chiqmaydi", () => {
    expect(shouldShowWhatsNew({ ...base, now: WHATS_NEW_UNTIL - 1 })).toBe(true);
    expect(shouldShowWhatsNew({ ...base, now: WHATS_NEW_UNTIL })).toBe(false);
  });
  it("bayroq o'chiq yoki sana noma'lum — chiqmaydi", () => {
    expect(shouldShowWhatsNew({ ...base, enabled: false })).toBe(false);
    expect(shouldShowWhatsNew({ ...base, registeredAt: undefined })).toBe(false);
    expect(shouldShowWhatsNew({ ...base, registeredAt: null })).toBe(false);
    expect(shouldShowWhatsNew({ ...base, registeredAt: "xato" })).toBe(false);
  });
});

describe("isWhatsNewReplay", () => {
  it("?yangilik=1 faqat sinov saytida", () => {
    expect(isWhatsNewReplay(true, "?yangilik=1")).toBe(true);
    expect(isWhatsNewReplay(false, "?yangilik=1")).toBe(false);
    expect(isWhatsNewReplay(true, "?yangilik=0")).toBe(false);
    expect(isWhatsNewReplay(true, "")).toBe(false);
  });
});

describe("qurilmadagi belgi", () => {
  afterEach(() => vi.unstubAllGlobals());
  const blocked = { getItem: () => { throw new Error("blok"); }, setItem: () => { throw new Error("blok"); } };
  const jar = () => {
    let value = "";
    return { get cookie() { return value; }, set cookie(v: string) { value = v.split(";")[0]; } };
  };
  it("localStorage bloklangan — cookie bilan eslab qoladi", () => {
    vi.stubGlobal("localStorage", blocked);
    vi.stubGlobal("document", jar());
    expect(hasSeenWhatsNew()).toBe(false);
    expect(markWhatsNewSeen()).toBe(true);
    expect(hasSeenWhatsNew()).toBe(true);
  });
  it("hech qayerga saqlanmasa — false (oyna ko'rsatilmaydi), xato tashlamaydi", () => {
    vi.stubGlobal("localStorage", blocked);
    vi.stubGlobal("document", { get cookie() { return ""; }, set cookie(_v: string) {} });
    expect(markWhatsNewSeen()).toBe(false);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DAILY_RESET_CRON,
  EXAM_RESET_CRON,
  dueBoundary,
  examWindow,
  isDailyBannerVisible,
  isScheduleActive,
  lastBoundary,
  nextBoundary,
  parseScheduleStart,
  scheduleStart,
  scheduledKey,
} from "../src/weekly-reset/weekly-schedule";

// Yangi haftalik jadval vaqt mantig'i (sof funksiyalar, bazasiz). Vaqtlar — Asia/Tashkent (+05:00).
const T = (local: string) => new Date(`${local}+05:00`);
const START = T("2026-12-19T01:00:00");

afterEach(() => {
  vi.useRealTimers();
  delete process.env.WEEKLY_SCHEDULE_START;
});

describe("WEEKLY_SCHEDULE_START", () => {
  it("ofsetli ISO vaqtni o'qiydi; bo'sh, noto'g'ri yoki ofsetsiz — null (jadval o'chiq)", () => {
    expect(parseScheduleStart("2026-12-19T01:00:00+05:00")?.toISOString()).toBe("2026-12-18T20:00:00.000Z");
    expect(parseScheduleStart("2026-12-18T20:00:00Z")?.toISOString()).toBe("2026-12-18T20:00:00.000Z");
    expect(parseScheduleStart(undefined)).toBeNull();
    expect(parseScheduleStart("")).toBeNull();
    expect(parseScheduleStart("  ")).toBeNull();
    expect(parseScheduleStart("ertaga")).toBeNull();
    expect(parseScheduleStart("2026-12-19T01:00:00")).toBeNull();
    expect(parseScheduleStart("2026-13-45T01:00:00+05:00")).toBeNull();
  });

  it("env o'rnatilmagan — jadval faol emas, imtihon hozirgidek ochiq (oynasiz)", () => {
    expect(scheduleStart({})).toBeNull();
    expect(isScheduleActive(T("2027-01-06T12:00:00"), null)).toBe(false);
    expect(examWindow(T("2027-01-06T12:00:00"), null)).toEqual({ enforced: false, open: true, opensAt: null, closesAt: null });
    expect(dueBoundary("exam", T("2027-01-09T02:00:00"), null)).toBeNull();
  });

  it("boshlanishdan oldin hech narsa: oyna yo'q, reset chegarasi yo'q", () => {
    const before = T("2026-12-19T00:59:59");
    expect(isScheduleActive(before, START)).toBe(false);
    expect(examWindow(T("2026-12-16T12:00:00"), START).enforced).toBe(false);
    expect(examWindow(before, START)).toMatchObject({ enforced: false, open: true });
    expect(dueBoundary("exam", before, START)).toBeNull();
    expect(dueBoundary("daily", before, START)).toBeNull();
  });

  it("boshlanish aynan shanba 01:00 — o'sha reset'dan boshlanadi", () => {
    expect(isScheduleActive(START, START)).toBe(true);
    expect(dueBoundary("exam", START, START)?.getTime()).toBe(START.getTime());
    // 12-14 dagi dushanba 22:00 boshlanishdan oldin — bajarilmaydi.
    expect(dueBoundary("daily", T("2026-12-20T12:00:00"), START)).toBeNull();
    expect(dueBoundary("daily", T("2026-12-21T21:59:59"), START)).toBeNull();
    expect(dueBoundary("daily", T("2026-12-21T22:00:00"), START)?.getTime()).toBe(T("2026-12-21T22:00:00").getTime());
  });

  it("boshlanish chegaralar orasida (chorshanba) — keyingi chegaralardan", () => {
    const mid = T("2026-12-23T10:00:00");
    expect(dueBoundary("exam", T("2026-12-24T10:00:00"), mid)).toBeNull();
    expect(dueBoundary("exam", T("2026-12-26T01:00:00"), mid)?.getTime()).toBe(T("2026-12-26T01:00:00").getTime());
    // Boshlangach oyna darhol amal qiladi: chorshanba — yopiq.
    expect(examWindow(T("2026-12-23T10:00:00"), mid)).toMatchObject({ enforced: true, open: false });
  });
});

describe("Imtihon oynasi: shanba 01:00 — dushanba 22:00", () => {
  it("shanba 00:59 yopiq, 01:00 ochiq", () => {
    expect(examWindow(T("2026-12-26T00:59:59"), START)).toEqual({ enforced: true, open: false, opensAt: T("2026-12-26T01:00:00"), closesAt: null });
    expect(examWindow(T("2026-12-26T01:00:00"), START)).toEqual({ enforced: true, open: true, opensAt: null, closesAt: T("2026-12-28T22:00:00") });
  });

  it("dushanba 21:59 ochiq, 22:00 yopiq (keyingi shanbagacha)", () => {
    expect(examWindow(T("2026-12-28T21:59:59"), START)).toMatchObject({ open: true, closesAt: T("2026-12-28T22:00:00") });
    expect(examWindow(T("2026-12-28T22:00:00"), START)).toEqual({ enforced: true, open: false, opensAt: T("2027-01-02T01:00:00"), closesAt: null });
  });

  it("yakshanba ochiq, seshanba–juma yopiq", () => {
    expect(examWindow(T("2026-12-27T15:00:00"), START).open).toBe(true);
    for (const d of ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"]) {
      expect(examWindow(T(`${d}T12:00:00`), START).open).toBe(false);
    }
  });

  it("birinchi hafta: 12-19 01:00 ochiladi, 12-21 22:00 yopiladi", () => {
    expect(examWindow(T("2026-12-19T01:00:00"), START)).toMatchObject({ open: true, closesAt: T("2026-12-21T22:00:00") });
    expect(examWindow(T("2026-12-21T22:00:00"), START)).toMatchObject({ open: false, opensAt: T("2026-12-26T01:00:00") });
  });

  it("soxta soat (vi.useFakeTimers) va env bilan — standart argumentlar", () => {
    process.env.WEEKLY_SCHEDULE_START = "2026-12-19T01:00:00+05:00";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T("2026-12-19T00:59:00"));
    expect(examWindow(new Date()).enforced).toBe(false);
    vi.setSystemTime(T("2026-12-22T09:00:00"));
    expect(examWindow(new Date())).toMatchObject({ enforced: true, open: false });
    vi.setSystemTime(T("2026-12-26T01:00:00"));
    expect(examWindow(new Date())).toMatchObject({ enforced: true, open: true });
  });
});

describe("Chegaralar, kalitlar, cron", () => {
  it("oxirgi va keyingi chegara (aynan chegarada — shu chegara oxirgi)", () => {
    expect(lastBoundary("exam", T("2026-12-26T01:00:00")).getTime()).toBe(T("2026-12-26T01:00:00").getTime());
    expect(lastBoundary("exam", T("2026-12-26T00:59:59")).getTime()).toBe(T("2026-12-19T01:00:00").getTime());
    expect(nextBoundary("exam", T("2026-12-26T01:00:00")).getTime()).toBe(T("2027-01-02T01:00:00").getTime());
    expect(lastBoundary("daily", T("2026-12-28T22:00:00")).getTime()).toBe(T("2026-12-28T22:00:00").getTime());
    expect(lastBoundary("daily", T("2026-12-28T21:59:59")).getTime()).toBe(T("2026-12-21T22:00:00").getTime());
    // Yil almashuvi.
    expect(lastBoundary("exam", T("2027-01-01T23:00:00")).getTime()).toBe(T("2026-12-26T01:00:00").getTime());
  });

  it("kalitlar Toshkent sanasi bo'yicha", () => {
    expect(scheduledKey("exam", T("2026-12-19T01:00:00"))).toBe("exam-2026-12-19");
    expect(scheduledKey("daily", T("2026-12-21T22:00:00"))).toBe("daily-2026-12-21");
  });

  it("kunlik lenta dushanba 12:00 dan", () => {
    expect(isDailyBannerVisible(T("2026-12-28T11:59:00"), false)).toBe(false);
    expect(isDailyBannerVisible(T("2026-12-28T12:00:00"), false)).toBe(true);
    expect(isDailyBannerVisible(T("2026-12-28T22:10:00"), false)).toBe(false);
    expect(isDailyBannerVisible(T("2026-12-28T22:10:00"), true)).toBe(true);
  });

  it("@Cron (Toshkent) va vercel.json (UTC) bir xil vaqtni bildiradi", () => {
    expect(EXAM_RESET_CRON).toBe("0 1 * * 6");
    expect(DAILY_RESET_CRON).toBe("0 22 * * 1");
    const crons = (JSON.parse(readFileSync(join(__dirname, "..", "vercel.json"), "utf8")) as { crons: { path: string; schedule: string }[] }).crons;
    const at = (path: string) => crons.find((c) => c.path === path)?.schedule;
    // Shanba 01:00 Toshkent = juma 20:00 UTC; dushanba 22:00 Toshkent = dushanba 17:00 UTC.
    expect(at("/cron/exam-week-reset")).toBe("0 20 * * 5");
    expect(at("/cron/daily-reset")).toBe("0 17 * * 1");
    expect(T("2026-12-19T01:00:00").getUTCDay()).toBe(5);
    expect(T("2026-12-19T01:00:00").getUTCHours()).toBe(20);
    expect(T("2026-12-21T22:00:00").getUTCDay()).toBe(1);
    expect(T("2026-12-21T22:00:00").getUTCHours()).toBe(17);
    // Eski shanba 22:00 yozuvi qoladi (boshlanishdan oldin ishlashi uchun), keyin kod uni o'chiradi.
    expect(at("/cron/weekly-reset")).toBe("0 17 * * 6");
  });
});

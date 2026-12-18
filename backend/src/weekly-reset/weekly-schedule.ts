// Yangi haftalik jadval (WEEKLY_SCHEDULE_START dan keyin) — sof funksiyalar, testlanadi.
// Vaqt zonasi Asia/Tashkent: doimiy UTC+5, yozgi vaqt yo'q.
//
//  A) shanba 01:00   — "exam" reset: random testlar va yakuniy imtihon urinishlari nolga.
//  B) dushanba 22:00 — "daily" reset: kunlik testlar, video va kalit so'zlar progressi nolga.
//  Yakuniy imtihon faqat shanba 01:00 dan dushanba 22:00 gacha ochiq.
//
// WEEKLY_SCHEDULE_START belgilanmagan yoki noto'g'ri bo'lsa — jadval O'CHIQ (eski shanba
// 22:00 mexanizmi va imtihonga kirish qoidalari o'zgarmaydi). Undan keyin eski mexanizm
// o'chadi (weekly-reset.service.ts → runWeekly/catchUp) va shu jadval ishlaydi.
//
// Cron (backend/vercel.json, UTC): shanba 01:00 Toshkent = juma 20:00 UTC ("0 20 * * 5"),
// dushanba 22:00 Toshkent = dushanba 17:00 UTC ("0 17 * * 1").

const TZ_OFFSET_MS = 5 * 3600_000;
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

export type ScheduledKind = "exam" | "daily";

export const WEEKLY_SCHEDULE = {
  timeZone: "Asia/Tashkent",
  /** Hafta kuni: 0 — yakshanba … 6 — shanba. */
  exam: { weekday: 6, hour: 1 },
  daily: { weekday: 1, hour: 22 },
  /** Kunlik reset ogohlantirish lentasi shu kuni shu soatdan. */
  dailyBannerHour: 12,
} as const;

/** @Cron ifodalari (Toshkent vaqti bilan). */
export const EXAM_RESET_CRON = `0 ${WEEKLY_SCHEDULE.exam.hour} * * ${WEEKLY_SCHEDULE.exam.weekday}`;
export const DAILY_RESET_CRON = `0 ${WEEKLY_SCHEDULE.daily.hour} * * ${WEEKLY_SCHEDULE.daily.weekday}`;

/** ISO vaqt, ofset bilan majburiy: 2026-12-19T01:00:00+05:00 yoki ...Z. */
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Env qiymatini o'qiydi. Bo'sh yoki noto'g'ri — null (jadval o'chiq). */
export function parseScheduleStart(raw: string | undefined | null): Date | null {
  const value = raw?.trim();
  if (!value || !ISO_WITH_OFFSET.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms) : null;
}

/** Jadval boshlanish vaqti (har chaqiruvda env'dan — testlarda almashtirish oson). */
export function scheduleStart(env: NodeJS.ProcessEnv = process.env): Date | null {
  return parseScheduleStart(env.WEEKLY_SCHEDULE_START);
}

export function isScheduleActive(now: Date, start: Date | null = scheduleStart()): boolean {
  return start !== null && now.getTime() >= start.getTime();
}

/** `now` dan oldingi (yoki aynan shu) eng yaqin "hafta kuni + soat" chegarasi (Toshkent). */
export function lastWeeklyBoundary(now: Date, weekday: number, hour: number): Date {
  const wall = new Date(now.getTime() + TZ_OFFSET_MS);
  const midnight = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
  const since = (wall.getUTCDay() - weekday + 7) % 7;
  let boundary = midnight - since * DAY_MS + hour * 3600_000;
  if (boundary > wall.getTime()) boundary -= WEEK_MS;
  return new Date(boundary - TZ_OFFSET_MS);
}

export function lastBoundary(kind: ScheduledKind, now: Date): Date {
  const s = WEEKLY_SCHEDULE[kind];
  return lastWeeklyBoundary(now, s.weekday, s.hour);
}

/** Keyingi chegara (aynan chegarada — keyingi haftaniki). */
export function nextBoundary(kind: ScheduledKind, now: Date): Date {
  return new Date(lastBoundary(kind, now).getTime() + WEEK_MS);
}

/** Reset kaliti — chegara sanasi (Toshkent) bo'yicha: "exam-2026-12-19", "daily-2026-12-21". */
export function scheduledKey(kind: ScheduledKind, boundary: Date): string {
  return `${kind}-${new Date(boundary.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10)}`;
}

/** Qo'lda (admin) bajariladigan reset kaliti — rejali kalitlar bilan to'qnashmaydi. */
export function manualScheduledKey(kind: ScheduledKind, now: Date): string {
  return `manual-${kind}-${now.toISOString().slice(0, 19)}`;
}

/**
 * Bajarilishi kerak bo'lgan oxirgi rejali chegara: jadval faol va chegara boshlanish
 * vaqtidan oldin bo'lmasa. Boshlanish aynan chegarada bo'lsa — o'sha chegaradan.
 */
export function dueBoundary(kind: ScheduledKind, now: Date, start: Date | null = scheduleStart()): Date | null {
  if (!isScheduleActive(now, start)) return null;
  const boundary = lastBoundary(kind, now);
  return boundary.getTime() >= start!.getTime() ? boundary : null;
}

export interface ExamWindow {
  /** Jadval faol — oyna qoidasi qo'llanadi. false bo'lsa imtihon hozirgidek (oynasiz). */
  enforced: boolean;
  open: boolean;
  /** Yopiq bo'lsa — keyingi ochilish (shanba 01:00). */
  opensAt: Date | null;
  /** Ochiq bo'lsa — yopilish (dushanba 22:00). */
  closesAt: Date | null;
}

/**
 * Yakuniy imtihon oynasi: shanba 01:00 (shu ham) dan dushanba 22:00 gacha (22:00 — yopiq).
 * Faqat soatdan hisoblanadi — cron yozgan bayroqqa bog'liq emas.
 */
export function examWindow(now: Date, start: Date | null = scheduleStart()): ExamWindow {
  if (!isScheduleActive(now, start)) return { enforced: false, open: true, opensAt: null, closesAt: null };
  const open = lastBoundary("exam", now).getTime() > lastBoundary("daily", now).getTime();
  return open
    ? { enforced: true, open: true, opensAt: null, closesAt: nextBoundary("daily", now) }
    : { enforced: true, open: false, opensAt: nextBoundary("exam", now), closesAt: null };
}

/** Kunlik reset lentasi: dushanba 12:00 dan 22:00 gacha (yoki reset bajarilayotgan bo'lsa — 2 soatgacha). */
export function isDailyBannerVisible(now: Date, resetRunning: boolean): boolean {
  const next = nextBoundary("daily", now);
  const from = next.getTime() - (WEEKLY_SCHEDULE.daily.hour - WEEKLY_SCHEDULE.dailyBannerHour) * 3600_000;
  if (now.getTime() >= from) return true;
  return resetRunning && now.getTime() - lastBoundary("daily", now).getTime() < 2 * 3600_000;
}

export function dailyBannerFrom(now: Date): Date {
  return new Date(nextBoundary("daily", now).getTime() - (WEEKLY_SCHEDULE.daily.hour - WEEKLY_SCHEDULE.dailyBannerHour) * 3600_000);
}

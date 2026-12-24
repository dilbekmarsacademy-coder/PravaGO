// Toshkent vaqti (UTC+5, yozgi vaqt yo'q) bo'yicha kun chegarasi.
const OFFSET_MS = 5 * 60 * 60 * 1000;

/** Toshkentdagi bugungi kun boshi (UTC Date). */
export function tashkentDayStart(now = new Date()): Date {
  const local = new Date(now.getTime() + OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - OFFSET_MS);
}

/** Toshkentdagi bugungi sana "YYYY-MM-DD". */
export function tashkentToday(now = new Date()): string {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

// Yakuniy imtihon oynasi (shanba 01:00 — dushanba 22:00, Asia/Tashkent) — UI uchun sof funksiyalar.
// Ochiq/yopiq holatini faqat server hal qiladi (GET /final-exam → window); bu yerda faqat ko'rsatish.

/** Server va mijoz soati farqi (ms): mijoz vaqti + offset = server vaqti. */
export function serverOffsetMs(serverNow: string | undefined, clientNow = Date.now()): number {
  if (!serverNow) return 0;
  const ms = Date.parse(serverNow);
  return Number.isFinite(ms) ? ms - clientNow : 0;
}

/** Qolgan vaqt: "2 kun 03:15:09", "03:15:09" yoki "00:00:00". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86_400);
  const pad = (n: number) => String(n).padStart(2, "0");
  const clock = `${pad(Math.floor((total % 86_400) / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return days > 0 ? `${days} kun ${clock}` : clock;
}

/**
 * Oyna yopilishigacha to'liq imtihon vaqtidan kam qolgan bo'lsa — qolgan daqiqalar
 * (urinish dushanba 22:00 da avtomatik yakunlanadi). Aks holda null.
 */
export function cappedMinutes(closesAt: string | null | undefined, minutes: number, serverNow: number): number | null {
  if (!closesAt) return null;
  const left = Date.parse(closesAt) - serverNow;
  if (!Number.isFinite(left) || left >= minutes * 60_000) return null;
  return Math.max(0, Math.floor(left / 60_000));
}

// Saytdagi haqiqiy kontent sonlari (bosh sahifa matnlari uchun): backend
// GET /meta/content-stats. Serverda 1 soat keshlanadi; olinmasa — null va
// matnlar sonsiz variantda chiqadi (hech qachon qo'lda yozilgan son emas).

export interface ContentCounts {
  /** Nashr qilingan biletlar. */
  tickets: number;
  /** Shu biletlardagi savollar. */
  ticketQuestions: number;
  /** Saytdagi jami chiqarilgan savollar. */
  totalQuestions: number;
}

const REVALIDATE_SEC = 3600;

/** Faqat to'liq va musbat sonlar — aks holda null (matn sonsiz chiqadi). */
export function validCounts(value: unknown): ContentCounts | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const ok = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n > 0;
  if (!ok(v.tickets) || !ok(v.ticketQuestions) || !ok(v.totalQuestions)) return null;
  return { tickets: v.tickets as number, ticketQuestions: v.ticketQuestions as number, totalQuestions: v.totalQuestions as number };
}

/** Server komponentlarda: keshlangan so'rov, 3 soniya kutish. */
export async function fetchContentCounts(): Promise<ContentCounts | null> {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base}/meta/content-stats`, { next: { revalidate: REVALIDATE_SEC }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    return validCounts(await res.json());
  } catch {
    return null;
  }
}

/** Ruscha ko'plik: 1 билет, 2 билета, 5 билетов. */
export function ruPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

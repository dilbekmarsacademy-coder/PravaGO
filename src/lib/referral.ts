// Taklif havolasi (?ref=KOD): kod ro'yxatdan o'tguncha brauzerda saqlanadi (30 kun).
// Server kodni tekshiradi va faqat ro'yxatdan o'tishda bir marta bog'laydi.

const KEY = "pi_ref";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const REFERRAL_CODE_RE = /^[23456789A-HJ-NP-Z]{8}$/;

export function normalizeReferralCode(raw: string | null | undefined): string | null {
  const code = raw?.trim().toUpperCase() ?? "";
  return REFERRAL_CODE_RE.test(code) ? code : null;
}

/** Birinchi kelgan taklif saqlanadi — keyingi havola uni almashtirmaydi. */
export function saveReferralCode(raw: string | null | undefined): void {
  const code = normalizeReferralCode(raw);
  if (!code || typeof localStorage === "undefined") return;
  try {
    if (readReferralCode()) return;
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    // localStorage yopiq (maxfiy rejim) — referalsiz davom etadi.
  }
}

export function readReferralCode(): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { code?: string; at?: number };
    if (!v.at || Date.now() - v.at > TTL_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    return normalizeReferralCode(v.code);
  } catch {
    return null;
  }
}

export function clearReferralCode(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // e'tiborsiz
  }
}

/** Shaxsiy havola: https://www.pravaishonch.uz/?ref=KOD */
export function referralLink(origin: string, code: string): string {
  return `${origin.replace(/\/$/, "")}/?ref=${encodeURIComponent(code)}`;
}

/** Bot orqali ro'yxatdan o'tish havolasi: referal kodi bo'lsa `?start=register-KOD` (bot uni saqlaydi). */
export function botRegisterUrl(botRegisterUrl: string, code: string | null): string {
  return code ? `${botRegisterUrl}-${code}` : botRegisterUrl;
}

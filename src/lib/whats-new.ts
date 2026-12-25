// "Sayt yangilandi" oynasi kimga va qachon chiqishi — sof qoida va qurilmadagi belgi.
// Oyna faqat kabinet bosh sahifasida (/kabinet) ulanadi. Backend migratsiyasi yo'q:
// akkaunt sanasi `/me` dagi `registeredAt` dan.

/** Shu vaqtdan OLDIN ochilgan akkauntlarga (v2 haqiqiy saytga chiqqan payt, Toshkent). */
export const WHATS_NEW_BEFORE = Date.parse("2026-12-25T01:00:00+05:00");
/** 2027-01-10 oxirgi kun — keyin oyna o'zi chiqmay qo'yadi. */
export const WHATS_NEW_UNTIL = Date.parse("2027-01-11T00:00:00+05:00");
/** Qayta ko'rish: `/kabinet?yangilik=1` (faqat sinov saytida). */
export const WHATS_NEW_PARAM = "yangilik";

const SEEN_KEY = "pt_v2_news_seen";

export interface WhatsNewInput {
  enabled: boolean;
  registeredAt: string | null | undefined;
  now: number;
  seen: boolean;
}

export function shouldShowWhatsNew({ enabled, registeredAt, now, seen }: WhatsNewInput): boolean {
  if (!enabled || seen || now >= WHATS_NEW_UNTIL || !registeredAt) return false;
  const opened = Date.parse(registeredAt);
  return Number.isFinite(opened) && opened < WHATS_NEW_BEFORE;
}

export function isWhatsNewReplay(staging: boolean, search: string): boolean {
  return staging && new URLSearchParams(search).get(WHATS_NEW_PARAM) === "1";
}

// Xotira bloklangan brauzerda localStorage/cookie xato tashlashi mumkin — sayt buzilmasin.
function readLocal(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}
function readCookie(): boolean {
  try {
    return document.cookie.split("; ").includes(`${SEEN_KEY}=1`);
  } catch {
    return false;
  }
}

export function hasSeenWhatsNew(): boolean {
  return readLocal() || readCookie();
}

/**
 * Oyna ochilishidan OLDIN belgilanadi. `false` — qurilma belgini umuman saqlamadi:
 * bunda oyna ko'rsatilmaydi (aks holda har kirishda qayta chiqardi).
 */
export function markWhatsNewSeen(): boolean {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Pastda cookie bilan ham urinib ko'riladi.
  }
  try {
    document.cookie = `${SEEN_KEY}=1; path=/; max-age=${60 * 60 * 24 * 60}; samesite=lax`;
  } catch {
    // e'tiborsiz
  }
  return hasSeenWhatsNew();
}

// "Bu bo'lim uchun obuna kerak" / "Bu bo'lim Premium tarifida" oynasi.
// Backend 403 PAYMENT_REQUIRED yoki VIDEO_NOT_INCLUDED qaytarsa yoki qulflangan
// bo'lim bosilsa — hodisa; kabinet qobig'i oynani ko'rsatadi. Qobiq ochiq bo'lmasa
// (masalan, test sahifasi) — kabinetga oyna bilan qaytiladi. /tolov ga majburan yuborilmaydi.

/** "exam" — imtihon bepul urinishi ishlatilgan (alohida matn). */
export type GateKind = "subscription" | "premium" | "exam";

const EVENT = "pravaishonch:subscription-gate";
let listeners = 0;

export function requestSubscriptionGate(kind: GateKind): void {
  if (typeof window === "undefined") return;
  if (listeners > 0) {
    window.dispatchEvent(new CustomEvent<GateKind>(EVENT, { detail: kind }));
    return;
  }
  const target = `/kabinet?obuna=${kind === "premium" ? "premium" : "1"}`;
  // Zaxira yo'l (global oyna ulanmagan bo'lsa): kabinetga oyna bilan qaytish.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (window.location.pathname + window.location.search !== target) window.location.assign(target);
}

/** Qobiq ulanadi; qaytgan funksiya — uzish. */
export function onSubscriptionGate(handler: (kind: GateKind) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<GateKind>).detail);
  window.addEventListener(EVENT, listener);
  listeners += 1;
  return () => {
    window.removeEventListener(EVENT, listener);
    listeners -= 1;
  };
}

/** `?obuna=1` / `?obuna=premium` — kabinet ochilganda oynani ko'rsatish uchun. */
export function gateFromQuery(value: string | null): GateKind | null {
  if (value === "premium") return "premium";
  if (value === "1") return "subscription";
  return null;
}

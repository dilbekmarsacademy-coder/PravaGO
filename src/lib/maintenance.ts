// Texnik tanaffus (butun sayt). Server tomonda o'qiladi (proxy va sahifa) —
// Vercel env `SITE_MAINTENANCE=true`; o'zgartirilgach qayta deploy kerak.
// Backend'da ham xuddi shu nomli env bor (API 503 SITE_MAINTENANCE).

export const MAINTENANCE_PATH = "/texnik-tanaffus";

export function siteMaintenance(): boolean {
  const v = process.env.SITE_MAINTENANCE?.trim().toLowerCase();
  return v === "true" || v === "1";
}

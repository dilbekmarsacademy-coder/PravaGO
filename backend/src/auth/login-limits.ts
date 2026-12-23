import { HttpException, HttpStatus } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";

// Kirish va ro'yxatdan o'tish cheklovi BAZADA (UserLoginAttempt) — Vercel'da har
// instansiyaning xotirasi alohida, shuning uchun @nestjs/throttler bunga yetmaydi.
// BARCHA chegaralar shu faylda (markaz logini, telefon + parol, ro'yxatdan o'tish,
// eski POST /me/register'ning IP-soat limiti).
//
// IP chegaralari ataylab katta: mobil operatorlarda (CGNAT) va markaz Wi-Fi'sida ko'p
// foydalanuvchi bitta IP ortida. Asosiy himoya — telefon bo'yicha chegara.
//
// `login` ustuni — urinish kaliti:
//   - markaz logini (eski "Men shu yerda o'qiyman": kichik harfli login);
//   - "phone:+998…"     — telefon + parol bilan kirish;
//   - "register:+998…"  — saytda ro'yxatdan o'tish.
// Kalitda parol hech qachon bo'lmaydi.

/** Kirish: hisob oynasi. */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/** Bitta telefon (yoki markaz logini) bo'yicha 15 daqiqada xato kirishlar. */
export const PHONE_LOGIN_MAX_FAILURES = 5;
/** Bitta IP bo'yicha 15 daqiqada xato kirishlar (telefon + parol va markaz logini — umumiy hisob). */
export const IP_LOGIN_MAX_FAILURES = 100;
/** Ro'yxatdan o'tish: telefon bo'yicha hisob oynasi va chegarasi (band raqamni sinab ko'rishga qarshi). */
export const REGISTER_PHONE_WINDOW_MS = 15 * 60 * 1000;
export const PHONE_REGISTER_MAX_ATTEMPTS = 5;
/** Ro'yxatdan o'tish: IP bo'yicha hisob oynasi — 1 soat. */
export const REGISTER_IP_WINDOW_MS = 60 * 60 * 1000;
/** IP bo'yicha soatlik chegara (standart). */
export const REGISTER_IP_MAX_PER_HOUR = 100;

/**
 * Bitta IP'dan soatiga ro'yxatdan o'tish chegarasi: yangi oqimda — urinishlar,
 * eski POST /me/register'da — muvaffaqiyatli ro'yxatdan o'tishlar (ikkalasida bir xil son).
 * `REGISTER_LIMIT_PER_IP_HOUR` bilan o'zgartiriladi (e2e testlar shu orqali).
 */
export function registerIpLimitPerHour(): number {
  const n = Number(process.env.REGISTER_LIMIT_PER_IP_HOUR);
  return Number.isInteger(n) && n > 0 ? n : REGISTER_IP_MAX_PER_HOUR;
}

/** Xato kirish deb hisoblanadigan sabablar (to'g'ri parol bilan "site_closed" va "rate_limited" kirmaydi). */
export const LOGIN_FAILURE_REASONS = ["bad_credentials", "inactive"];

export function phoneKey(phone: string | null, raw: string): string {
  return `phone:${phone ?? raw.replace(/\D/g, "").slice(0, 20)}`.slice(0, 100);
}

/** Kabinetda parolni almashtirish urinishlari (foydalanuvchi bo'yicha). */
export function passwordChangeKey(userId: string): string {
  return `pwchange:${userId}`;
}

export function registerKey(phone: string): string {
  return `register:${phone}`;
}

export const REGISTER_KEY_PREFIX = "register:";

export function rateLimited(code: "LOGIN_RATE_LIMITED" | "REGISTER_RATE_LIMITED"): HttpException {
  const message =
    code === "LOGIN_RATE_LIMITED"
      ? "Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring."
      : "Juda ko'p ro'yxatdan o'tish urinishi. Birozdan keyin qayta urinib ko'ring.";
  return new HttpException({ statusCode: 429, code, message }, HttpStatus.TOO_MANY_REQUESTS);
}

type Db = Pick<PrismaService, "userLoginAttempt"> | Prisma.TransactionClient;

/** Kirish: shu kalit va shu IP bo'yicha oxirgi 15 daqiqadagi xato urinishlar. */
export async function loginFailures(db: Db, key: string, ip: string): Promise<{ key: number; ip: number }> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const failed = { success: false, reason: { in: LOGIN_FAILURE_REASONS }, createdAt: { gte: since } };
  const [byKey, byIp] = await Promise.all([
    db.userLoginAttempt.count({ where: { login: key, ...failed } }),
    db.userLoginAttempt.count({ where: { ip, ...failed } }),
  ]);
  return { key: byKey, ip: byIp };
}

/** Ro'yxatdan o'tish: shu telefon bo'yicha (15 daqiqa) va shu IP bo'yicha (1 soat) barcha urinishlar. */
export async function registerAttempts(db: Db, key: string, ip: string): Promise<{ key: number; ip: number }> {
  const now = Date.now();
  const [byKey, byIp] = await Promise.all([
    db.userLoginAttempt.count({ where: { login: key, createdAt: { gte: new Date(now - REGISTER_PHONE_WINDOW_MS) } } }),
    db.userLoginAttempt.count({ where: { ip, login: { startsWith: REGISTER_KEY_PREFIX }, createdAt: { gte: new Date(now - REGISTER_IP_WINDOW_MS) } } }),
  ]);
  return { key: byKey, ip: byIp };
}

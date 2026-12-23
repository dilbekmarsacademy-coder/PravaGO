import { HttpException, HttpStatus } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";

// Kirish va ro'yxatdan o'tish cheklovi BAZADA (UserLoginAttempt) — Vercel'da har
// instansiyaning xotirasi alohida, shuning uchun @nestjs/throttler bunga yetmaydi.
//
// `login` ustuni — urinish kaliti:
//   - markaz logini (eski "Men shu yerda o'qiyman": kichik harfli login);
//   - "phone:+998…"     — telefon + parol bilan kirish;
//   - "register:+998…"  — saytda ro'yxatdan o'tish.
// Kalitda parol hech qachon bo'lmaydi.

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/** Bitta telefon bo'yicha 15 daqiqada xato kirishlar. */
export const PHONE_LOGIN_MAX_FAILURES = 5;
/**
 * Bitta IP bo'yicha 15 daqiqada xato kirishlar (markaz logini bilan umumiy).
 * Markaz sinfi bitta Wi-Fi'dan kiradi — bir kishi butun sinfni bloklamasin.
 */
export const IP_LOGIN_MAX_FAILURES = 20;
/** Bitta telefon bo'yicha 15 daqiqada ro'yxatdan o'tish urinishlari (band raqamni sinab ko'rishga qarshi). */
export const PHONE_REGISTER_MAX_ATTEMPTS = 5;
/** Bitta IP bo'yicha 15 daqiqada ro'yxatdan o'tish urinishlari. */
export const IP_REGISTER_MAX_ATTEMPTS = 20;

/** Xato kirish deb hisoblanadigan sabablar (to'g'ri parol bilan "site_closed" va "rate_limited" kirmaydi). */
export const LOGIN_FAILURE_REASONS = ["bad_credentials", "inactive"];

export function phoneKey(phone: string | null, raw: string): string {
  return `phone:${phone ?? raw.replace(/\D/g, "").slice(0, 20)}`.slice(0, 100);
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

/** Ro'yxatdan o'tish: shu telefon va shu IP bo'yicha oxirgi 15 daqiqadagi barcha urinishlar. */
export async function registerAttempts(db: Db, key: string, ip: string): Promise<{ key: number; ip: number }> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const [byKey, byIp] = await Promise.all([
    db.userLoginAttempt.count({ where: { login: key, createdAt: { gte: since } } }),
    db.userLoginAttempt.count({ where: { ip, login: { startsWith: REGISTER_KEY_PREFIX }, createdAt: { gte: since } } }),
  ]);
  return { key: byKey, ip: byIp };
}

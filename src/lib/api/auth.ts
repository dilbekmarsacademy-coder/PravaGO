// Telefon + parol bilan kirish va ro'yxatdan o'tish (v2).
// Token faqat javobdan olinib localStorage'ga yoziladi; parol hech qayerda saqlanmaydi.

import type { ExamStatus } from "@/components/home/types";
import { clearReferralCode, readReferralCode } from "@/lib/referral";
import type { Locale } from "@/lib/i18n/dictionary";
import { clearRegistration } from "@/lib/registration-store";
import { resetSavedStore } from "@/lib/saved/store";
import { ApiError, clearSessionToken, currentSessionToken, setCenterSessionToken, setSessionToken } from "./session";
import { SITE_CLOSED, detectSiteMaintenance, notifySiteClosed } from "./site-closed";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

interface IssuedSession {
  token: string;
  expiresAt: string;
  type: "SELF" | "CENTER";
}

export interface PasswordRegisterInput {
  firstName: string;
  lastName: string;
  phone: string;
  password: string;
  passwordConfirm: string;
  examStatus: ExamStatus;
  consent: true;
  preferredLanguage?: Locale;
}

async function post(path: string, body: unknown, token?: string | null): Promise<IssuedSession> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    await detectSiteMaintenance(res);
    let code: string | undefined;
    let details: Record<string, unknown> | undefined;
    try {
      details = (await res.json()) as Record<string, unknown>;
      code = typeof details.code === "string" ? details.code : undefined;
    } catch {
      // javob JSON emas
    }
    throw new ApiError(res.status, code, details);
  }
  return (await res.json()) as IssuedSession;
}

/** Yangi akkaunt sessiyasiga o'tish: oldingi foydalanuvchining mahalliy ma'lumotlari tozalanadi. */
function adopt(session: IssuedSession): void {
  clearRegistration();
  clearSessionToken();
  resetSavedStore();
  if (session.type === "CENTER") setCenterSessionToken(session.token);
  else setSessionToken(session.token);
}

export async function passwordLogin(phone: string, password: string): Promise<void> {
  try {
    adopt(await post("/auth/login", { phone, password }));
  } catch (err) {
    if (err instanceof ApiError && err.status === 403 && err.code === SITE_CLOSED) notifySiteClosed();
    throw err;
  }
}

/**
 * Ro'yxatdan o'tish. Joriy qurilma sessiyasi (bo'lsa) yuboriladi: u toza anonim
 * bo'lsa, server o'sha foydalanuvchini akkauntga aylantiradi. Yangi sessiya
 * yaratilmaydi — token yo'q bo'lsa so'rov sessiyasiz ketadi.
 */
export async function passwordRegister(input: PasswordRegisterInput): Promise<void> {
  // Taklif havolasidan kelgan referal kodi (bo'lsa) — server bir marta bog'laydi.
  const ref = readReferralCode();
  adopt(await post("/auth/register", ref ? { ...input, ref } : input, currentSessionToken()));
  clearReferralCode();
}

/**
 * Foydalanuvchi akkauntga kirganmi — mavjud token bilan /me (yangi sessiya ochilmaydi,
 * 401 da qayta urinmaydi). Token yo'q yoki tarmoq xatosi — false.
 */
export async function isSignedIn(): Promise<boolean> {
  const token = currentSessionToken();
  if (!token) return false;
  try {
    const res = await fetch(`${API_BASE_URL}/me`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return false;
    const me = (await res.json()) as { registered?: boolean; type?: string };
    return Boolean(me.registered) || me.type === "CENTER";
  } catch {
    return false;
  }
}

/**
 * Akkauntdan chiqish: serverdagi shu sessiya o'chiriladi (parolli akkaunt va markaz
 * o'quvchisi), keyin mahalliy token, profil nusxasi va saqlanganlar tozalanadi.
 * Tarmoq xatosida ham mahalliy ma'lumot tozalanadi.
 */
export async function signOut(): Promise<void> {
  const token = currentSessionToken();
  if (token) {
    await fetch(`${API_BASE_URL}/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
  }
  clearRegistration();
  clearSessionToken();
  resetSavedStore();
}

// ---- Telegram bot havolasi (parol o'rnatish) ----

export type TelegramLinkInfo = { purpose: "register" | "reset"; firstName: string | null; expiresAt: string };

/** Havolani tekshiradi — SARFLAMAYDI. Eskirgan/ishlatilgan — ApiError(410, LINK_INVALID). */
export async function inspectTelegramLink(token: string): Promise<TelegramLinkInfo> {
  const res = await fetch(`${API_BASE_URL}/auth/telegram-link/inspect`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), referrerPolicy: "no-referrer" });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, typeof body.code === "string" ? body.code : undefined);
  return body as unknown as TelegramLinkInfo;
}

/** Parolni saqlaydi (havola shu yerda sarflanadi) va yangi seansni qabul qiladi. */
export async function completeTelegramLink(token: string, password: string, passwordConfirm: string): Promise<void> {
  adopt(await post("/auth/telegram-link/complete", { token, password, passwordConfirm }));
}

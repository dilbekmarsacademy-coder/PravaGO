// v2 kabinet: hisoblagichlar, profil (faqat o'qiladi), to'lov tarixi (faqat o'ziniki),
// faol seanslar va parolni almashtirish. Hammasi sessiya bilan; userId serverda.

import type { ExamStatus } from "@/components/home/types";
import { authFetch } from "./session";

export interface KabinetSummary {
  savedCount: number;
  /** Xato savollar bo'limi hali yo'q — hozircha 0. */
  mistakesCount: number;
  /** Saytdagi jami chiqarilgan savollar. */
  totalQuestions: number;
}

export type SubscriptionStatus = "active" | "expired" | "none" | "center";

export interface KabinetProfile {
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  examStatus: ExamStatus | null;
  type: "SELF" | "CENTER";
  access: boolean;
  subscription: { status: SubscriptionStatus; tariff: string | null; expiresAt: string | null; unlimited: boolean };
  hasPassword: boolean;
}

export interface PaymentHistoryItem {
  id: string;
  /** To'langan (tasdiqlangan) vaqt, bo'lmasa yaratilgan vaqt. */
  date: string;
  method: "payme" | "click" | "manual";
  /** So'mda. */
  amount: number;
  status: "paid" | "pending" | "cancelled";
  tariff: string | null;
}

export interface SessionItem {
  id: string;
  device: string;
  /** Aniqlanmasa null — "Noma'lum qurilma". */
  os: string | null;
  browser: string | null;
  deviceType: "mobile" | "tablet" | "desktop";
  createdAt: string;
  lastSeenAt: string | null;
  current: boolean;
}

export const getKabinetSummary = () => authFetch<KabinetSummary>("/me/summary");
export const getKabinetProfile = () => authFetch<KabinetProfile>("/me/profile");
export const getPaymentHistory = () => authFetch<PaymentHistoryItem[]>("/me/payment-history");
export const listSessions = () => authFetch<SessionItem[]>("/auth/sessions");
export const revokeSession = (id: string) => authFetch<void>(`/auth/sessions/${encodeURIComponent(id)}/revoke`, { method: "POST" });

/** `currentPassword` null — majburiy almashtirish (admin bergan vaqtinchalik parol bilan kirilgan). */
export function changePassword(currentPassword: string | null, newPassword: string, newPasswordConfirm: string): Promise<{ sessionsRevoked: number }> {
  const body = currentPassword === null ? { newPassword, newPasswordConfirm } : { currentPassword, newPassword, newPasswordConfirm };
  return authFetch("/auth/password", { method: "POST", body: JSON.stringify(body) });
}

// v2 5-bosqich: imtihonda tushgan savollar, referal, Bilimlar jangi, avatar.

import type { ExamCategory } from "@/config/exam-categories";
import type { Locale } from "@/lib/i18n/dictionary";
import { authFetch } from "./session";
import { resolveAssetUrl } from "./test";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

export type ExamReportStatus = "sent" | "reviewing" | "added" | "rejected";

export interface ExamReportInput {
  language: Locale;
  category: ExamCategory;
  examDate: string;
  text: string;
  options: string[];
  correctIndex: number | null;
  comment?: string;
}

export interface ExamReport extends Omit<ExamReportInput, "comment" | "category"> {
  id: string;
  category: string;
  comment: string | null;
  status: ExamReportStatus;
  adminNote: string | null;
  createdAt: string;
}

export function createExamReport(input: ExamReportInput): Promise<ExamReport> {
  return authFetch("/me/exam-reports", { method: "POST", body: JSON.stringify(input) });
}

export function myExamReports(): Promise<{ items: ExamReport[]; todayCount: number; dailyLimit: number }> {
  return authFetch("/me/exam-reports");
}

export interface ReferralInfo {
  code: string;
  joined: number;
  paid: number;
  items: { name: string; joinedAt: string; paid: boolean }[];
}

export function getReferral(): Promise<ReferralInfo> {
  return authFetch("/me/referral");
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  avatarUrl: string | null;
  tests: number;
  correct: number;
  timeSec: number;
  online: boolean;
}

const withAvatar = (e: LeaderboardEntry): LeaderboardEntry => ({ ...e, avatarUrl: resolveAssetUrl(e.avatarUrl) });

/** Ommaviy ro'yxat (sessiyasiz, CDN keshli). */
export async function getLeaderboard(top: 10 | 100): Promise<{ entries: LeaderboardEntry[]; generatedAt: string }> {
  const res = await fetch(`${API_BASE_URL}/leaderboard?top=${top}`);
  if (!res.ok) throw new Error(`leaderboard ${res.status}`);
  const body = (await res.json()) as { entries: LeaderboardEntry[]; generatedAt: string };
  return { ...body, entries: body.entries.map(withAvatar) };
}

export async function getMyRank(): Promise<{ hidden: boolean; entry: LeaderboardEntry | null }> {
  const r = await authFetch<{ hidden: boolean; entry: LeaderboardEntry | null }>("/me/leaderboard");
  return { ...r, entry: r.entry ? withAvatar(r.entry) : null };
}

export function setLeaderboardHidden(hidden: boolean): Promise<{ hidden: boolean }> {
  return authFetch("/me/leaderboard-visibility", { method: "PUT", body: JSON.stringify({ hidden }) });
}

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Vercel funksiyasi so'rov tanasini ~4.5 MB bilan cheklaydi — kattaroq rasm brauzerda kichraytiriladi. */
const UPLOAD_SAFE_BYTES = 4 * 1024 * 1024;

async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("shrink"))), "image/jpeg", 0.9));
}

export async function uploadAvatar(file: File): Promise<{ avatarUrl: string | null }> {
  const blob = file.size > UPLOAD_SAFE_BYTES ? await shrink(file) : file;
  const form = new FormData();
  form.append("file", blob, file.size > UPLOAD_SAFE_BYTES ? "avatar.jpg" : file.name);
  const r = await authFetch<{ avatarUrl: string }>("/me/avatar", { method: "POST", body: form });
  return { avatarUrl: resolveAssetUrl(r.avatarUrl) };
}

export function removeAvatar(): Promise<{ avatarUrl: null }> {
  return authFetch("/me/avatar", { method: "DELETE" });
}

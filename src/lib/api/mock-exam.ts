// "Imtihon topshirish" (v2): vaqt va natija faqat serverda. Imtihon davomida to'g'ri
// javob, izoh va kalit so'z kelmaydi — faqat yakunlangach tahlilda.

import { authFetch } from "./session";
import { resolveAssetUrl } from "./test";
import type { LocalizedText } from "@/lib/i18n/localized";

export type MockExamStatus = "in_progress" | "finished" | "expired";

export interface MockExamSettings {
  questions: number;
  minutes: number;
  freeAttempts: number;
  passCorrect: number;
}

export interface MockExamSummary {
  id: string;
  status: MockExamStatus;
  startedAt: string;
  deadlineAt: string;
  finishedAt: string | null;
  total: number;
  minutes: number;
  passCorrect: number;
  answered: number;
  correct: number;
  wrong: number;
  unanswered: number;
  passed: boolean | null;
  durationSec: number;
}

export interface MockExamState extends MockExamSummary {
  remainingMs: number;
  items: { answered: boolean }[];
  watermark: { phone: string | null; id: string };
}

export interface MockExamOverview {
  settings: MockExamSettings;
  available: number;
  unlimited: boolean;
  attemptsUsed: number;
  /** Obunasizda qolgan bepul urinishlar; obunachida null. */
  freeLeft: number | null;
  active: (MockExamSummary & { remainingMs: number }) | null;
}

export interface MockExamQuestionContent {
  text: LocalizedText;
  imageUrl: string | null;
  imageSmallUrl?: string;
  imageWidth: number | null;
  imageHeight: number | null;
  options: { id: string; text: LocalizedText }[];
}

export interface MockExamQuestion {
  position: number;
  question: MockExamQuestionContent;
  selectedOptionId: string | null;
}

export interface MockExamReviewItem {
  position: number;
  question: MockExamQuestionContent & { source: LocalizedText };
  selectedOptionId: string | null;
  correctOptionId: string;
  result: "correct" | "wrong" | "unanswered";
  /** Faqat obunachilarga. */
  explanation: LocalizedText | null;
  /** Izoh bor, lekin obunasiz — yopiq. */
  explanationLocked: boolean;
}

export interface MockExamResults {
  attempts: number;
  passed: number;
  averageCorrect: number | null;
  bestCorrect: number | null;
  /** Hamma urinishda savollar soni bir xil bo'lsa — o'sha son, aks holda null. */
  sameTotal: number | null;
  averagePercent: number | null;
  best: { correct: number; total: number; percent: number } | null;
  items: MockExamSummary[];
}

export interface MockExamMistakes {
  exams: number;
  total: number;
  items: (MockExamReviewItem & { attemptId: string; examDate: string })[];
}

const base = "/mock-exam";
export const getMockExamOverview = () => authFetch<MockExamOverview>(base);
export const startMockExam = () => authFetch<MockExamState>(base, { method: "POST" });
export const getMockExam = (id: string) => authFetch<MockExamState>(`${base}/${encodeURIComponent(id)}`);
// Backend rasm yo'lini nisbiy (/media/...) beradi — API manziliga aylantiriladi.
function withAssets<T extends MockExamQuestionContent>(q: T): T {
  return { ...q, imageUrl: resolveAssetUrl(q.imageUrl), ...(q.imageSmallUrl ? { imageSmallUrl: resolveAssetUrl(q.imageSmallUrl) ?? undefined } : {}) };
}
const withItemAssets = <T extends { question: MockExamQuestionContent }>(item: T): T => ({ ...item, question: withAssets(item.question) });

export const getMockExamQuestions = (id: string) =>
  authFetch<MockExamQuestion[]>(`${base}/${encodeURIComponent(id)}/questions`).then((qs) => qs.map(withItemAssets));
export const answerMockExam = (id: string, position: number, optionId: string) =>
  authFetch<MockExamState>(`${base}/${encodeURIComponent(id)}/answers`, { method: "POST", body: JSON.stringify({ position, optionId }) });
export const finishMockExam = (id: string) => authFetch<MockExamState>(`${base}/${encodeURIComponent(id)}/finish`, { method: "POST" });
export const getMockExamReview = (id: string) =>
  authFetch<{ summary: MockExamSummary; items: MockExamReviewItem[] }>(`${base}/${encodeURIComponent(id)}/review`).then((r) => ({ ...r, items: r.items.map(withItemAssets) }));
export const getMockExamResults = () => authFetch<MockExamResults>(`${base}/results`);
export const getMockExamMistakes = () => authFetch<MockExamMistakes>(`${base}/mistakes`).then((m) => ({ ...m, items: m.items.map(withItemAssets) }));

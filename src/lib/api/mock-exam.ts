// "Imtihon topshirish" (v2): vaqt va natija faqat serverda. Imtihon davomida to'g'ri
// javob, izoh va kalit so'z kelmaydi — faqat yakunlangach tahlilda.

import { authFetch } from "./session";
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
export const getMockExamQuestions = (id: string) => authFetch<MockExamQuestion[]>(`${base}/${encodeURIComponent(id)}/questions`);
export const answerMockExam = (id: string, position: number, optionId: string) =>
  authFetch<MockExamState>(`${base}/${encodeURIComponent(id)}/answers`, { method: "POST", body: JSON.stringify({ position, optionId }) });
export const finishMockExam = (id: string) => authFetch<MockExamState>(`${base}/${encodeURIComponent(id)}/finish`, { method: "POST" });
export const getMockExamReview = (id: string) => authFetch<{ summary: MockExamSummary; items: MockExamReviewItem[] }>(`${base}/${encodeURIComponent(id)}/review`);
export const getMockExamResults = () => authFetch<MockExamResults>(`${base}/results`);
export const getMockExamMistakes = () => authFetch<MockExamMistakes>(`${base}/mistakes`);

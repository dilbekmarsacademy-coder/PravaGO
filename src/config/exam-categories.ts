// Haydovchilik guvohnomasi toifalari — backend: backend/src/common/exam-categories.ts (ro'yxat bir xil bo'lsin).
export const EXAM_CATEGORIES = ["A", "B", "C", "D", "BE", "CE", "DE"] as const;
export type ExamCategory = (typeof EXAM_CATEGORIES)[number];

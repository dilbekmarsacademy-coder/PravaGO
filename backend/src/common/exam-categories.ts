// Haydovchilik guvohnomasi toifalari — ro'yxat shu yerdan o'zgaradi (frontend: src/config/exam-categories.ts).
export const EXAM_CATEGORIES = ["A", "B", "C", "D", "BE", "CE", "DE"] as const;
export type ExamCategory = (typeof EXAM_CATEGORIES)[number];

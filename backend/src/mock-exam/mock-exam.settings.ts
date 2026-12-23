import type { PrismaService } from "../prisma/prisma.service";

// "Imtihon topshirish" sozlamalari — admin panelda o'zgartiriladi (AppSetting).
// Urinish boshlanganda nusxalanadi: keyin o'zgarsa ham eski natijalar buzilmaydi.

export const MOCK_EXAM_SETTINGS_KEY = "mock_exam_settings";

export interface MockExamSettings {
  /** Savollar soni. */
  questions: number;
  /** Vaqt (daqiqa). */
  minutes: number;
  /** Obunasiz foydalanuvchiga bepul urinishlar. */
  freeAttempts: number;
  /** O'tish uchun kerakli to'g'ri javoblar. */
  passCorrect: number;
}

export const DEFAULT_MOCK_EXAM_SETTINGS: MockExamSettings = { questions: 30, minutes: 30, freeAttempts: 1, passCorrect: 27 };

export const MOCK_EXAM_LIMITS = {
  questions: { min: 5, max: 100 },
  minutes: { min: 5, max: 180 },
  freeAttempts: { min: 0, max: 10 },
} as const;

/** Bazadagi qiymat noto'g'ri bo'lsa — standart qiymat (sayt buzilmaydi). */
export function normalizeSettings(raw: unknown): MockExamSettings {
  const v = (raw ?? {}) as Partial<Record<keyof MockExamSettings, unknown>>;
  const int = (x: unknown, fallback: number, min: number, max: number) => (Number.isInteger(x) && (x as number) >= min && (x as number) <= max ? (x as number) : fallback);
  const d = DEFAULT_MOCK_EXAM_SETTINGS;
  const questions = int(v.questions, d.questions, MOCK_EXAM_LIMITS.questions.min, MOCK_EXAM_LIMITS.questions.max);
  return {
    questions,
    minutes: int(v.minutes, d.minutes, MOCK_EXAM_LIMITS.minutes.min, MOCK_EXAM_LIMITS.minutes.max),
    freeAttempts: int(v.freeAttempts, d.freeAttempts, MOCK_EXAM_LIMITS.freeAttempts.min, MOCK_EXAM_LIMITS.freeAttempts.max),
    passCorrect: int(v.passCorrect, Math.min(d.passCorrect, questions), 1, questions),
  };
}

export async function loadMockExamSettings(prisma: PrismaService): Promise<MockExamSettings> {
  const row = await prisma.appSetting.findUnique({ where: { key: MOCK_EXAM_SETTINGS_KEY } });
  return normalizeSettings(row?.value);
}

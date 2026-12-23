// Kurs va progress ma'lumotlarini olish uchun API qatlami: o'quv dasturi
// (data/curriculum.ts) + serverdagi video/test progressi. Sun'iy kechikish va
// tasodifiy xato YO'Q — xato holati faqat haqiqiy tarmoq/server xatosida chiqadi.

import type { Day, ExamProgress, Topic, TopicProgress } from "@/lib/course-types";
import { COURSE_DAYS, COURSE_TOPICS } from "@/data/curriculum";
import { MOCK_EXAM_PROGRESS, MOCK_TOPIC_PROGRESS } from "@/lib/mock/progress";
import { listLessonStatuses, type LessonStatus } from "./lessons";
import { listPassedBeforeTopics, listTestAttempts, type TestAttempt } from "./test";
import { getReadyCounts } from "./ready";

export interface DashboardData {
  days: Day[];
  topics: Topic[];
  topicProgress: TopicProgress[];
  examProgress: ExamProgress;
}

export async function getDashboardData(options?: { forceError?: boolean }): Promise<DashboardData> {
  // Sinov uchun xato holatini majburan chaqirish (skeleton → "qayta urinish").
  if (options?.forceError) throw new Error("Ma'lumotlarni yuklab bo'lmadi");

  // Video progressi va test natijalari haqiqiy backend'dan; ular ishlamasa ham
  // kabinet ochiladi (foizlar shunchaki ko'rsatilmaydi).
  const [lessons, attempts, ready, passedBefore] = await Promise.all([
    listLessonStatuses().catch(() => [] as LessonStatus[]),
    listTestAttempts().catch(() => [] as TestAttempt[]),
    getReadyCounts().catch(() => null),
    listPassedBeforeTopics().catch(() => [] as string[]),
  ]);
  const topics = withReadyCounts(COURSE_TOPICS, ready);

  return {
    days: COURSE_DAYS,
    topics,
    topicProgress: withPassedBefore(withTestAttempts(withLessonProgress(MOCK_TOPIC_PROGRESS, topics, lessons), topics, attempts), topics, passedBefore),
    examProgress: MOCK_EXAM_PROGRESS,
  };
}

/**
 * Server bergan savol soni (faqat to'g'ri javobi belgilanganlar). Testida
 * hali bitta ham shunday savol yo'q mavzu — test ulanmagan deb hisoblanadi
 * (faqat video), ketma-ketlikni to'smaydi. Server javob bermasa — o'zgarishsiz.
 */
export function withReadyCounts(topics: Topic[], ready: Record<string, number> | null): Topic[] {
  if (!ready) return topics;
  return topics.map((topic) => {
    if (!topic.testSlug || ready[topic.testSlug] === undefined) return topic;
    const count = ready[topic.testSlug];
    return count > 0 ? { ...topic, questionCount: count } : { ...topic, testSlug: undefined, questionCount: 0 };
  });
}

/** Serverda saqlangan test natijalarini mavzu progressiga qo'shadi (`testSlug` bo'yicha). */
export function withTestAttempts(progress: TopicProgress[], topics: Topic[], attempts: TestAttempt[]): TopicProgress[] {
  const topicBySlug = new Map(topics.flatMap((topic) => (topic.testSlug ? [[topic.testSlug, topic] as const] : [])));
  const byTopic = new Map(progress.map((item) => [item.topicId, item]));
  for (const attempt of attempts) {
    const topic = topicBySlug.get(attempt.topicSlug);
    if (!topic) continue;
    const base = byTopic.get(topic.id) ?? { topicId: topic.id, videoWatched: false, pdfOpened: false, attempts: [] };
    byTopic.set(topic.id, { ...base, attempts: [...base.attempts, { percent: attempt.percent, date: attempt.createdAt }] });
  }
  return [...byTopic.values()];
}

/** Haftalik yangilanishgacha o'tilgan mavzular: qulf yopilmasin (natijalar esa nolda qoladi). */
export function withPassedBefore(progress: TopicProgress[], topics: Topic[], slugs: string[]): TopicProgress[] {
  if (slugs.length === 0) return progress;
  const passed = new Set(slugs);
  const byTopic = new Map(progress.map((item) => [item.topicId, item]));
  for (const topic of topics) {
    if (!topic.testSlug || !passed.has(topic.testSlug)) continue;
    const base = byTopic.get(topic.id) ?? { topicId: topic.id, videoWatched: false, pdfOpened: false, attempts: [] };
    byTopic.set(topic.id, { ...base, passedBefore: true });
  }
  return [...byTopic.values()];
}

/** Server bergan video holatini mavzu progressiga qo'shadi (`lessonId` bo'yicha). */
export function withLessonProgress(
  progress: TopicProgress[],
  topics: Topic[],
  lessons: LessonStatus[],
): TopicProgress[] {
  const byLesson = new Map(lessons.map((lesson) => [lesson.lessonId, lesson]));
  const byTopic = new Map(progress.map((item) => [item.topicId, item]));
  for (const topic of topics) {
    const lesson = topic.lessonId ? byLesson.get(topic.lessonId) : undefined;
    if (!lesson) continue;
    const base = byTopic.get(topic.id) ?? { topicId: topic.id, videoWatched: false, pdfOpened: false, attempts: [] };
    // Faqat videoli mavzu haftalik yangilanishgacha ko'rilgan bo'lsa — yakuniy imtihon qulfi qayta yopilmaydi.
    const passedBefore = base.passedBefore || (!topic.testSlug && Boolean(lesson.everCompleted));
    byTopic.set(topic.id, { ...base, videoWatched: lesson.completed, videoPercent: lesson.watchedPercent, ...(passedBefore ? { passedBefore } : {}) });
  }
  return [...byTopic.values()];
}

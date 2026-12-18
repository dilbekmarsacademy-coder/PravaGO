// "Ekran rasmi" fayllari: har bir savol imtihon dasturining ekran rasmi (savol, variantlar,
// yashil belgilangan javob va rasm), matnda esa faqat qisqa javoblar ro'yxati
// ("1.тротуарда 2.А ва Б 3.усули ..."). Savollarni AI rasmdan o'qiydi (stageScreens);
// bu yerda — AI'siz qismi: aniqlash, rasm tartibi, javoblar ro'yxati va bilet raqami.

import type { ExtractedStructure } from "./structure";
import type { Line } from "./types";

/** Kamida shuncha rasm bo'lsa va matnli savollar rasmlarning yarmidan kam bo'lsa — ekran rasmlari. */
export const MIN_SCREENS = 3;

const TICKET_RE = /(\d{1,3})\s*[-–.]?\s*(?:билет|bilet)(?![\p{L}])/iu;

/** Hujjat tartibidagi rasm havolalari (takrorlarsiz). */
export function documentImageRefs(lines: Line[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of lines) for (const img of l.images) if (!seen.has(img.ref)) seen.add(img.ref), out.push(img.ref);
  return out;
}

/** Matnda shuncha "To'g'ri javob:" qatori yoki ✓ belgisi bo'lsa — savollar matnda (ekran rasmi emas). */
export const MIN_TEXT_ANSWER_MARKS = 3;
/**
 * Ekran rasmi faylida matn — faqat qisqa javoblar ro'yxati (~10–40 belgi har savolga).
 * Har rasmga shundan ko'p matn bo'lsa, savollar matnda, ammo parser ularni tanimagan.
 */
export const MAX_SCREEN_TEXT_CHARS_PER_IMAGE = 200;

export const NO_QUESTIONS_MESSAGE = "Fayldan savol topilmadi: variant formatini tekshiring (masalan «a) …», «b) …» yoki «F1 …», to'g'ri javob ✓ yoki «To'g'ri javob: …» bilan)";

// "To'g'ri javob: ..." (lotin/kirill/rus) — faqat aniq ibora; oddiy "Javob:" yoki "Javoblar" emas.
const TEXT_ANSWER_LINE = /^\s*(?:\d{1,3}\s*[.)]\s*)?(?:to['ʻ’`‘]?g['ʻ’`‘]?ri\s+javob(?:i)?|тўғри\s+жавоб(?:и)?|тугри\s+жавоб(?:и)?|правильный\s+ответ)\s*[:\-–—]/iu;
const CHECK_MARK = /[✓✔☑]/u;

/** Matnda savol borligini ko'rsatadigan belgilar: "To'g'ri javob:" qatorlari va ✓ belgili qatorlar. */
export function textAnswerMarks(lines: Line[]): number {
  return lines.filter((l) => TEXT_ANSWER_LINE.test(l.text) || CHECK_MARK.test(l.text)).length;
}

function textChars(lines: Line[]): number {
  return lines.reduce((n, l) => n + l.text.replace(/\s+/g, "").length, 0);
}

/**
 * Fayl qanday ishlanadi:
 * - "screens" — ekran rasmlari: savollarni AI rasmdan o'qiydi (pullik);
 * - "text" — matndagi savollar (parser topgani) ishlatiladi;
 * - "no_questions" — matnda savol bor (✓, "To'g'ri javob:", ko'p matn), lekin parser bittasini ham
 *   tanimadi: AI ekran tahlili boshlanmaydi, admin "savol topilmadi" xabarini ko'radi.
 */
export function screensDecision(structure: ExtractedStructure, imageCount: number, lines: Line[]): "screens" | "text" | "no_questions" {
  const parsed = structure.questions.length;
  const marks = textAnswerMarks(lines);
  // Kalit/javob fayllarida savol bo'lmasligi tabiiy — ular "savol topilmadi" emas. Lekin matnida ✓ bor
  // "kalit yozuvi" — aslida variantlari tanilmagan savol (variantlar savol matniga qo'shilib ketgan).
  const hasKeys = structure.answerKeys.length > 0 || structure.keywords.some((k) => !CHECK_MARK.test(k.questionText ?? ""));
  const noQuestions = parsed === 0 && !hasKeys;
  if (marks >= MIN_TEXT_ANSWER_MARKS) return noQuestions ? "no_questions" : "text";
  if (imageCount < MIN_SCREENS || parsed >= imageCount / 2) return "text";
  if (noQuestions && textChars(lines) > imageCount * MAX_SCREEN_TEXT_CHARS_PER_IMAGE) return "no_questions";
  return "screens";
}

/** "4. билет", "4-bilet" → 4. */
export function ticketNumber(text: string): number | null {
  const m = text.match(TICKET_RE);
  return m ? Number(m[1]) : null;
}

/**
 * Raqamlangan qisqa javoblar: "1.тротуарда2.А ва Б", "9.4м10.тақиқланади", "15,яшил".
 * Raqamlar ketma-ket qidiriladi (1, 2, 3 ...), shuning uchun javob ichidagi son
 * ("9.4м") keyingi raqam deb olinmaydi. Bilet sarlavhasi qatori o'tkazib yuboriladi.
 */
export function numberedAnswers(lines: Line[], max = 100): Map<number, string> {
  const text = lines
    .map((l) => l.text)
    .filter((t) => !TICKET_RE.test(t) || t.replace(TICKET_RE, "").trim().length > 3)
    .join("\n");
  const marks: { n: number; start: number; end: number }[] = [];
  let pos = 0;
  const find = (n: number) => {
    const re = new RegExp(`(?<!\\d)${n}\\s*[.,)]\\s*`, "gu");
    re.lastIndex = pos;
    return re.exec(text);
  };
  for (let n = 1; n <= max; n++) {
    // Tushib qolgan raqam (1–2 ta) bo'lsa, keyingisidan davom etamiz.
    let m = find(n);
    for (let skip = 1; !m && skip <= 2; skip++) if ((m = find(n + skip))) n += skip;
    if (!m) break;
    marks.push({ n, start: m.index, end: m.index + m[0].length });
    pos = m.index + m[0].length;
  }
  const out = new Map<number, string>();
  marks.forEach((m, i) => {
    const answer = text
      .slice(m.end, marks[i + 1]?.start ?? text.length)
      .replace(/\s+/g, " ")
      .trim();
    if (answer) out.set(m.n, answer);
  });
  return out;
}

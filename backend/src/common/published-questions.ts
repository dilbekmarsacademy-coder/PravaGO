import type { Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { STUDENT_QUESTION_WHERE } from "./question-content";

// Saytdagi savollar soni — YAGONA manba (bosh sahifa, kabinet, meta matnlar).
// Biletlarga "Saytda bor" savollar nusxa sifatida qo'shiladi (boshqa id, boshqa rasm
// fayli), shuning uchun takrorlar matn + variantlar + rasm mazmuni (sha256) bo'yicha birlashtiriladi.

/** Saytda ko'rinadigan (chiqarilgan) savol: kurs mavzusida yoki nashr qilingan to'plamda. */
export const PUBLISHED_QUESTION_WHERE = {
  ...STUDENT_QUESTION_WHERE,
  topic: { deletedAt: null, OR: [{ kind: "course" }, { kind: "collection", published: true }] },
} satisfies Prisma.QuestionWhereInput;

export function normalizeText(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bb\u02bc`'"«»„“”]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const MEDIA_RE = /\/media\/([0-9a-f-]{36})/i;

export interface DedupeQuestion {
  id: string;
  text: string;
  imageUrl: string | null;
  options: { text: string }[];
}

/** Bir xil savol (matn, variantlar to'plami, rasm mazmuni) — bitta kalit. */
export function questionKey(q: DedupeQuestion, mediaHash: ReadonlyMap<string, string>): string {
  const mediaId = q.imageUrl ? MEDIA_RE.exec(q.imageUrl)?.[1] : undefined;
  const image = q.imageUrl ? (mediaId ? mediaHash.get(mediaId) ?? q.imageUrl : q.imageUrl.replace(/^https?:\/\/[^/]+/, "")) : "";
  const options = q.options.map((o) => normalizeText(o.text)).sort().join("|");
  return `${normalizeText(q.text)}#${options}#${image}`;
}

/** Takrorlarsiz: har kalitdan birinchi uchragan savol qoladi. */
export function dedupeQuestions<T extends DedupeQuestion>(rows: readonly T[], mediaHash: ReadonlyMap<string, string>): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const q of rows) {
    const key = questionKey(q, mediaHash);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
  }
  return out;
}

/** /media/<id> rasmlarining sha256 xeshlari (bir xil rasm — bir xil kalit). */
export async function mediaHashes(prisma: PrismaService, imageUrls: readonly (string | null)[]): Promise<Map<string, string>> {
  const ids = [...new Set(imageUrls.flatMap((u) => (u ? MEDIA_RE.exec(u)?.[1] ?? [] : [])))];
  if (ids.length === 0) return new Map();
  const rows = await prisma.mediaAsset.findMany({ where: { id: { in: ids } }, select: { id: true, sha256: true } });
  return new Map(rows.map((r) => [r.id, r.sha256]));
}

/** Berilgan shartdagi savollar, takrorlarsiz (barqaror tartibda). */
export async function distinctQuestions(prisma: PrismaService, where: Prisma.QuestionWhereInput): Promise<DedupeQuestion[]> {
  const rows = await prisma.question.findMany({
    where,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, text: true, imageUrl: true, options: { select: { text: true } } },
  });
  return dedupeQuestions(rows, await mediaHashes(prisma, rows.map((r) => r.imageUrl)));
}

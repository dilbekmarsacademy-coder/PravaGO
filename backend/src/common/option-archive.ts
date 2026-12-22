// Variantni arxivlash (yumshoq o'chirish) — "Savol tahrirlash" va bilet tahriri bir xil yo'l bilan.
// Qattiq o'chirish yo'q: id'lar eski urinishlarda (optionOrder, selectedOptionId) va auditda qoladi.

import type { Prisma } from "@prisma/client";
import { ARCHIVED_ANY } from "../prisma/active-options.extension";

/** Arxivdagi variantlar tartibi shu chegaradan pastda: faol (1..6) va vaqtinchalik (-1000..) tartib bilan to'qnashmaydi. */
const ARCHIVE_ORDER_CEILING = -100_000;

/**
 * Variantlarni arxivlaydi: `archivedAt`, `archivedById`, `isCorrect=false` va manfiy (noyob) tartib —
 * UNIQUE(questionId, order) faol variantlar uchun bo'shaydi. Matn va id o'zgarmaydi.
 */
export async function archiveOptions(tx: Prisma.TransactionClient, questionId: string, ids: string[], adminId: string | null, now = new Date()): Promise<void> {
  if (!ids.length) return;
  const min = await tx.option.aggregate({ where: { questionId, archivedAt: ARCHIVED_ANY }, _min: { order: true } });
  let order = Math.min(ARCHIVE_ORDER_CEILING, min._min.order ?? 0) - 1;
  for (const id of ids) {
    await tx.option.update({ where: { id }, data: { archivedAt: now, archivedById: adminId, isCorrect: false, order } });
    order -= 1;
  }
}

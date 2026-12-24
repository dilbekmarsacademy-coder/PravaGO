// Admin shaxsan ochgan imtihon (FinalExamAccessGrant) va urinishlarni yangilash (FinalExamCountReset) —
// o'qish yordamchilari. Ruxsat faqat haftalik oynani chetlab o'tadi.

import type { FinalExamAccessGrant, FinalExamType, Prisma } from "@prisma/client";

export const GRANT_DURATIONS = { "1d": 1, "3d": 3, "7d": 7, until_closed: null } as const;
export type GrantDuration = keyof typeof GRANT_DURATIONS;

type Db = Pick<Prisma.TransactionClient, "finalExamAccessGrant" | "finalExamCountReset">;

/** Hozir amal qiladigan ruxsat (yopilmagan va muddati o'tmagan) yoki null. */
export function activeGrantWhere(userId: string | undefined, now: Date): Prisma.FinalExamAccessGrantWhereInput {
  return { ...(userId ? { userId } : {}), revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

export function activeGrant(db: Db, userId: string, now = new Date()): Promise<FinalExamAccessGrant | null> {
  return db.finalExamAccessGrant.findFirst({ where: activeGrantWhere(userId, now), orderBy: { grantedAt: "desc" } });
}

/** Shu turdagi urinishlar qaysi vaqtdan boshlab sanaladi (oxirgi "yangilash"); yo'q bo'lsa null. */
export async function countFrom(db: Db, userId: string, type: FinalExamType): Promise<Date | null> {
  const last = await db.finalExamCountReset.findFirst({ where: { userId, type }, orderBy: { resetAt: "desc" }, select: { resetAt: true } });
  return last?.resetAt ?? null;
}

export function grantExpiry(duration: GrantDuration, now: Date): Date | null {
  const days = GRANT_DURATIONS[duration];
  return days === null ? null : new Date(now.getTime() + days * 86_400_000);
}

/** Kurs sharti: kodda o'chiq (FINAL_EXAM_REQUIRES_COURSE); env bilan yoqiladi (sinov va kelajak uchun). */
export function requiresCourse(base: boolean): boolean {
  return base || process.env.FINAL_EXAM_REQUIRES_COURSE === "true";
}

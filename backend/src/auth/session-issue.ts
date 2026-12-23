import { UnauthorizedException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { deviceLabel } from "../common/device";
import type { PrismaService } from "../prisma/prisma.service";
import { SESSION_TTL_MS, hashToken, newSessionToken } from "./auth.service";

/** Markaz o'quvchisining eski (almashtirilgan) sessiyalari shuncha saqlanadi — eski qurilma aniq "SESSION_REPLACED" oladi. */
const STALE_SESSION_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface IssuedSession {
  token: string;
  expiresAt: Date;
  /** Akkaunt turi — klient markaz o'quvchisining "yagona qurilma" kuzatuvini yoqishi uchun. */
  type: "SELF" | "CENTER";
}

/**
 * Parol bilan muvaffaqiyatli kirgan foydalanuvchiga yangi sessiya.
 * Token faqat javobda qaytadi — bazada sha256 xeshi.
 *
 * Markaz o'quvchisi (CENTER) — yagona faol qurilma: User.activeSessionId bitta
 * UPDATE bilan yangi sessiyaga yoziladi, oldingilari keyingi so'rovda 401
 * SESSION_REPLACED oladi. Bir vaqtdagi ikki kirishda oxirgi yozilgan g'olib —
 * yutqazgan kirishga darhol 401 qaytadi ("kirdim" deb qolmasligi uchun).
 *
 * `extra(tx, sessionId)` — shu tranzaksiyada qo'shimcha yozuvlar (urinish logi va h.k.).
 */
export async function issuePasswordSession(
  prisma: PrismaService,
  user: { id: string; type: "SELF" | "CENTER" },
  userAgent: string | null,
  extra?: (tx: Prisma.TransactionClient, sessionId: string) => Promise<unknown>,
): Promise<IssuedSession> {
  const token = newSessionToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const center = user.type === "CENTER";
  const session = await prisma.$transaction(async (tx) => {
    const created = await tx.session.create({
      data: { userId: user.id, tokenHash: hashToken(token), userAgent, lastSeenAt: now, expiresAt },
      select: { id: true },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { ...(center ? { activeSessionId: created.id } : {}), lastLoginAt: now, lastActiveAt: now, lastDevice: userAgent ? deviceLabel(userAgent) : null },
    });
    if (center) {
      await tx.session.deleteMany({ where: { userId: user.id, id: { not: created.id }, createdAt: { lt: new Date(now.getTime() - STALE_SESSION_KEEP_MS) } } });
    }
    if (extra) await extra(tx, created.id);
    return created;
  });
  if (center) {
    const current = await prisma.user.findUnique({ where: { id: user.id }, select: { activeSessionId: true } });
    if (current?.activeSessionId !== session.id) {
      throw new UnauthorizedException({ statusCode: 401, code: "SESSION_REPLACED", message: "Bu akkauntga boshqa qurilmadan kirildi" });
    }
  }
  return { token, expiresAt, type: user.type };
}

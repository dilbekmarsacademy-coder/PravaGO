import { ForbiddenException, Injectable, Logger } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { randomInt } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";

// Chalkash belgilarsiz (0/O, 1/I/L yo'q) — og'zaki aytish va yozish oson.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 8;
export const REFERRAL_CODE_RE = /^[23456789A-HJ-NP-Z]{8}$/;

export function newReferralCode(): string {
  let s = "";
  for (let i = 0; i < CODE_LENGTH; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

/** Ism + familiyaning bosh harfi ("Dilnoza Y."). Telefon va to'liq familiya hech qachon chiqmaydi. */
export function publicName(firstName: string | null, lastName: string | null): string {
  const first = (firstName ?? "").trim() || "—";
  const initial = (lastName ?? "").trim().charAt(0).toUpperCase();
  return initial ? `${first} ${initial}.` : first;
}

export interface ReferralDto {
  code: string;
  joined: number;
  paid: number;
  items: { name: string; joinedAt: Date; paid: boolean }[];
}

@Injectable()
export class ReferralService {
  constructor(private readonly prisma: PrismaService) {}

  /** Kod birinchi so'rovda yaratiladi (UNIQUE to'qnashuvda qayta urinadi). */
  async ensureCode(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true, registeredAt: true } });
    if (!user?.registeredAt) throw new ForbiddenException({ statusCode: 403, code: "NOT_REGISTERED", message: "Avval ro'yxatdan o'ting" });
    if (user.referralCode) return user.referralCode;
    for (let i = 0; i < 5; i++) {
      const code = newReferralCode();
      try {
        // Ikki parallel so'rov: faqat bo'sh bo'lsa yoziladi.
        const n = await this.prisma.user.updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: code } });
        if (n.count === 0) break;
        return code;
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
      }
    }
    const again = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
    if (!again.referralCode) throw new Error("Referal kodi yaratilmadi");
    return again.referralCode;
  }

  async mine(userId: string): Promise<ReferralDto> {
    const code = await this.ensureCode(userId);
    const rows = await this.prisma.referral.findMany({
      where: { referrerId: userId },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        createdAt: true,
        referredUser: { select: { firstName: true, lastName: true, paymentStatus: true, orders: { where: { status: "PAID" }, select: { id: true }, take: 1 } } },
      },
    });
    const items = rows.map((r) => ({
      name: publicName(r.referredUser.firstName, r.referredUser.lastName),
      joinedAt: r.createdAt,
      paid: r.referredUser.paymentStatus === "PAID" || r.referredUser.orders.length > 0,
    }));
    return { code, joined: items.length, paid: items.filter((i) => i.paid).length, items };
  }
}

const logger = new Logger("Referral");

/**
 * Ro'yxatdan o'tishda bir marta: noma'lum kod, o'zini o'zi taklif va takroriy bog'lash
 * jim e'tiborsiz qoldiriladi (ro'yxatdan o'tish to'xtamaydi). Bog'langan referal o'zgarmaydi
 * (referredUserId UNIQUE, faqat INSERT).
 */
export async function linkReferralOnRegister(db: Pick<PrismaClient, "user" | "referral">, referredUserId: string, rawCode: string | null | undefined): Promise<boolean> {
  const code = rawCode?.trim().toUpperCase();
  if (!code || !REFERRAL_CODE_RE.test(code)) return false;
  try {
    const referrer = await db.user.findUnique({ where: { referralCode: code }, select: { id: true, registeredAt: true } });
    if (!referrer?.registeredAt || referrer.id === referredUserId) return false;
    const res = await db.referral.createMany({ data: [{ referrerId: referrer.id, referredUserId }], skipDuplicates: true });
    return res.count === 1;
  } catch (err) {
    logger.warn(`Referal bog'lanmadi: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

import { Injectable, NotFoundException } from "@nestjs/common";
import { deviceLabel, deviceParts, type DeviceType } from "../common/device";
import { PrismaService } from "../prisma/prisma.service";
import type { SessionUser } from "./auth.service";

/** Profildagi "Faol seanslar" qatori. Token va IP qaytarilmaydi. */
export interface SessionItemDto {
  id: string;
  /** Masalan "Android · Chrome" (User-Agent'dan, shaxsiy ma'lumotsiz). */
  device: string;
  /** Operatsion tizim va brauzer (aniqlanmasa null). */
  os: string | null;
  browser: string | null;
  deviceType: DeviceType;
  /** Kirgan vaqt. */
  createdAt: Date;
  /** Oxirgi faollik (5 daqiqa aniqlikda). */
  lastSeenAt: Date | null;
  /** Shu so'rov kelgan seans. */
  current: boolean;
}

const MAX_SESSIONS = 50;

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Foydalanuvchining amaldagi seanslari. Markaz o'quvchisida faqat bitta
   * (faol) seans amalda — almashtirilganlari ro'yxatga kirmaydi.
   */
  async list(user: SessionUser): Promise<SessionItemDto[]> {
    const owner = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { type: true, activeSessionId: true } });
    const rows = await this.prisma.session.findMany({
      where: {
        userId: user.id,
        expiresAt: { gt: new Date() },
        ...(owner.type === "CENTER" ? { id: owner.activeSessionId ?? "" } : {}),
      },
      orderBy: [{ lastSeenAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: MAX_SESSIONS,
      select: { id: true, userAgent: true, createdAt: true, lastSeenAt: true },
    });
    return rows.map((s) => {
      const parts = deviceParts(s.userAgent);
      return { id: s.id, device: deviceLabel(s.userAgent), os: parts.os, browser: parts.browser, deviceType: parts.type, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, current: s.id === user.sessionId };
    });
  }

  /** O'z seansini yopish (shu yoki boshqa qurilma). Boshqa foydalanuvchining seansi — 404. */
  async revoke(user: SessionUser, sessionId: string): Promise<void> {
    const [, removed] = await this.prisma.$transaction([
      this.prisma.user.updateMany({ where: { id: user.id, activeSessionId: sessionId }, data: { activeSessionId: null } }),
      this.prisma.session.deleteMany({ where: { id: sessionId, userId: user.id } }),
    ]);
    if (removed.count === 0) throw new NotFoundException({ statusCode: 404, code: "SESSION_NOT_FOUND", message: "Seans topilmadi" });
  }
}

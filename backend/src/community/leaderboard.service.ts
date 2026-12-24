import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { publicName } from "./referral.service";

/** Ro'yxat 2 daqiqa keshlanadi (xotirada + CDN sarlavhasi). */
export const LEADERBOARD_CACHE_MS = 2 * 60 * 1000;
/** Oxirgi faollik shundan yangi bo'lsa — onlayn (SessionMiddleware lastActiveAt'ni ~5 daqiqada yozadi). */
export const ONLINE_WINDOW_MS = 5 * 60 * 1000;

export interface LeaderboardEntry {
  rank: number;
  name: string;
  avatarUrl: string | null;
  tests: number;
  correct: number;
  timeSec: number;
  online: boolean;
}

interface Row {
  rank: bigint | number;
  firstName: string | null;
  lastName: string | null;
  avatarAssetId: string | null;
  tests: number;
  correct: number;
  timeSec: number;
  lastActiveAt: Date | null;
}

// Reytingga kiradiganlar: ro'yxatdan o'tgan, faol, "ko'rinmaslik"ni yoqmagan, bloklanmagan.
const ELIGIBLE = Prisma.sql`u."registeredAt" IS NOT NULL AND u."isActive" AND NOT u."leaderboardHidden" AND NOT u."siteAccessBlocked" AND s.tests > 0`;

export const avatarUrl = (assetId: string | null) => (assetId ? `/media/${assetId}.webp` : null);

@Injectable()
export class LeaderboardService {
  private cache: { at: number; entries: LeaderboardEntry[] } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Top 10 / Top 100. Javobda hech qanday identifikator, telefon yoki to'liq familiya yo'q. */
  async top(limit: number): Promise<{ entries: LeaderboardEntry[]; generatedAt: Date }> {
    if (limit !== 10 && limit !== 100) throw new BadRequestException({ statusCode: 400, code: "LEADERBOARD_LIMIT", message: "top=10 yoki top=100" });
    const now = Date.now();
    if (!this.cache || now - this.cache.at > LEADERBOARD_CACHE_MS) {
      const rows = await this.prisma.$queryRaw<Row[]>`
        SELECT ROW_NUMBER() OVER (ORDER BY s.tests DESC, s.correct DESC, s."timeSec" ASC, s."updatedAt" ASC) AS rank,
               u."firstName", u."lastName", u."avatarAssetId", s.tests, s.correct, s."timeSec", u."lastActiveAt"
        FROM "LeaderboardStat" s JOIN "User" u ON u.id = s."userId"
        WHERE ${ELIGIBLE}
        ORDER BY s.tests DESC, s.correct DESC, s."timeSec" ASC, s."updatedAt" ASC
        LIMIT 100`;
      this.cache = { at: now, entries: rows.map((r) => toEntry(r, now)) };
    }
    return { entries: this.cache.entries.slice(0, limit), generatedAt: new Date(this.cache.at) };
  }

  /** Foydalanuvchining o'z o'rni (ro'yxatdan tashqarida bo'lsa ham). */
  async me(userId: string): Promise<{ hidden: boolean; entry: LeaderboardEntry | null }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { leaderboardHidden: true } });
    const hidden = Boolean(user?.leaderboardHidden);
    if (hidden) return { hidden, entry: null };
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT (
               SELECT COUNT(*) FROM "LeaderboardStat" s JOIN "User" u ON u.id = s."userId"
               WHERE ${ELIGIBLE}
                 AND (s.tests, s.correct, -s."timeSec") > (me.tests, me.correct, -me."timeSec")
             ) + 1 AS rank,
             mu."firstName", mu."lastName", mu."avatarAssetId", me.tests, me.correct, me."timeSec", mu."lastActiveAt"
      FROM "LeaderboardStat" me JOIN "User" mu ON mu.id = me."userId"
      WHERE me."userId" = ${userId} AND me.tests > 0`;
    return { hidden, entry: rows[0] ? toEntry(rows[0], Date.now()) : null };
  }

  async setHidden(userId: string, hidden: boolean): Promise<{ hidden: boolean }> {
    await this.prisma.user.update({ where: { id: userId }, data: { leaderboardHidden: hidden } });
    this.cache = null;
    return { hidden };
  }

  /** Testlar uchun. */
  resetCache(): void {
    this.cache = null;
  }
}

function toEntry(r: Row, now: number): LeaderboardEntry {
  return {
    rank: Number(r.rank),
    name: publicName(r.firstName, r.lastName),
    avatarUrl: avatarUrl(r.avatarAssetId),
    tests: r.tests,
    correct: r.correct,
    timeSec: r.timeSec,
    online: Boolean(r.lastActiveAt && now - r.lastActiveAt.getTime() < ONLINE_WINDOW_MS),
  };
}

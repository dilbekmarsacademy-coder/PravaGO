import { ConflictException, Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  FULL_RESET_KEY,
  INITIAL_WEEK_KEY,
  RESET_CRON,
  RESET_SCHEDULE,
  bannerFrom,
  isBannerVisible,
  isScheduledBoundary,
  lastResetBoundary,
  manualWeekKey,
  nextResetAt,
  weekKeyOf,
} from "./schedule";
import {
  DAILY_RESET_CRON,
  EXAM_RESET_CRON,
  WEEKLY_SCHEDULE,
  dailyBannerFrom,
  dueBoundary,
  examWindow,
  isDailyBannerVisible,
  isScheduleActive,
  lastBoundary,
  manualScheduledKey,
  nextBoundary,
  scheduleStart,
  scheduledKey,
  type ScheduledKind,
} from "./weekly-schedule";

// Haftalik natijalar yangilanishi (har shanba 22:00, Asia/Tashkent — RESET_SCHEDULE, schedule.ts).
//
// Foydalanuvchi tomonida natijalar nolga tushadi, lekin hech narsa o'chirilmaydi:
// avval har bir yozuv WeeklyResultArchive'ga nusxalanadi, keyin manba yozuvlarga
// `archivedAt` qo'yiladi — foydalanuvchi API'lari faqat `archivedAt = null`
// yozuvlarni ko'radi, admin esa hammasini. Ikkalasi bitta tranzaksiyada:
// arxivlash xato bersa, nollash ham bajarilmaydi.
//
// Yangilanadi: mavzu testlari (TopicTestAttempt), tugallangan random testlar
// (RandomTestAttempt), javoblar logi (AnswerLog), ular asosidagi AI xulosa
// (AiStudentInsight), VIDEO progressi (LessonProgress: foiz, joy, "ko'rildi") va
// KALIT SO'ZLAR progressi (KeywordReview "Tanishdim" + TopicKeywordsView
// "Tanishib chiqdim"). Shu bilan foydalanuvchida yangi oqim (video → kalit
// so'zlar → test, User.topicFlowGatingEnabled) yoqiladi.
// Tegilmaydi: akkaunt, profil, tarif/to'lovlar, saqlanganlar, yakuniy imtihon
// urinishlari va sertifikatlar, tugallanmagan random test. Yakuniy imtihon qulfi
// qayta yopilmaydi: o'tilgan testlar arxivda ham hisoblanadi, video esa
// LessonProgress.firstCompletedAt orqali (nollanmaydi).
// weeklyResetExempt akkauntga (masalan "Umar") hech qaysi qadam tegmaydi —
// video/kalit so'zlar progressi va oqim bayrog'i "initial-launch"da ham.
//
// Ishga tushirish: Vercel Cron (backend/vercel.json → POST /cron/weekly-reset),
// @Cron (doimiy ishlaydigan serverda), catch-up (GET /meta/reset-status va
// cron chaqirilganda: o'tgan shanba 22:00 bajarilmagan bo'lsa) va admin
// "Hozir yangilash". Bir martalik "initial-launch" — INITIAL_RESET_ON_DEPLOY=true.
// Catch-up/cron jadval kuchga kirgunga qadar (RESET_SCHEDULE.firstResetLocal)
// va chegaradan keyin boshqa umumiy nollash (qo'lda / to'liq) bajarilgan bo'lsa
// hech narsa qilmaydi — o'sha hafta "covered" deb belgilanadi.
//
// Bir martalik TO'LIQ nollash ("full-…", CLI `npm run reset:all-now` yoki admin
// POST /admin/weekly-resets/full): hamma foydalanuvchi, weeklyResetExempt ham;
// yuqoridagilarga qo'shimcha — yakuniy imtihon urinishlari (faoli yopiladi) va
// sertifikatlar arxivlanadi (Certificate.archivedAt — kabinetda ko'rinmaydi,
// o'chirilmaydi), o'tilgan mavzular ketma-ketligi ham boshidan (passedBefore
// faqat oxirgi to'liq nollashdan keyingi arxivni hisoblaydi).
// Bitta foydalanuvchi: admin "Progressni to'liq nolga tushirish" va bir martalik
// "tester-reset" (TESTER_RESET_ON_DEPLOY=true) — xuddi shu qadamlar, faqat u uchun.
//
// YANGI JADVAL (WEEKLY_SCHEDULE_START, weekly-schedule.ts) kuchga kirgach yuqoridagi
// shanba 22:00 mexanizmi O'CHADI (runWeekly/catchUp/manual hech narsa qilmaydi) va
// o'sha qadamlar ikki profilga bo'linadi — bir hafta uchun ikki marta nollash bo'lmaydi:
//  • "exam"  (shanba 01:00, kalit exam-YYYY-MM-DD): random testlar + yakuniy imtihon
//    urinishlari (faoli avval baholanib yopiladi — FinalExamService hook'i). Sertifikat qoladi.
//  • "daily" (dushanba 22:00, kalit daily-YYYY-MM-DD): mavzu testlari, javoblar logi,
//    AI xulosa, video va kalit so'zlar progressi, oqim bayrog'i. Mavzular ketma-ketligi ham
//    qayta yopiladi: passedBefore oxirgi "daily" reset'dan oldingi arxivni hisoblamaydi
//    (test-attempts.service.ts) — tarix arxivda va firstCompletedAt'da saqlanadi.
// Ikkalasida ham weeklyResetExempt akkauntlarga tegilmaydi. Chegaradan KEYIN yaratilgan
// yozuvlar (cutoff) arxivlanmaydi — kechikkan cron yangi hafta natijasini o'chirmaydi.

export type ResetTrigger = "cron" | "catchup" | "manual" | "initial" | "tester" | "user" | "full";
/** legacy — eski shanba 22:00 qadamlari; exam/daily — yangi jadval profillari. */
export type ResetProfile = "legacy" | ScheduledKind;

export interface ResetCounts {
  topicTests: number;
  randomTests: number;
  answers: number;
  aiInsights: number;
  /** Nollangan video progress yozuvlari (LessonProgress). */
  videoProgress: number;
  /** O'chirilgan "Tanishdim" belgilari (KeywordReview). */
  keywordReviews: number;
  /** O'chirilgan "Tanishib chiqdim" belgilari (TopicKeywordsView). */
  keywordViews: number;
  /** Yangi oqim yoqilgan foydalanuvchilar (topicFlowGatingEnabled false → true). */
  flowEnabled: number;
  /** Arxivlangan yakuniy imtihon urinishlari (faqat to'liq nollashda). */
  finalExams: number;
  /** Arxivlangan (kabinetdan yashirilgan) sertifikatlar (faqat to'liq nollashda). */
  certificates: number;
}

export interface ResetResult {
  weekKey: string;
  /** Allaqachon bajarilgan yoki boshqa jarayon bajaryapti. */
  skipped: boolean;
  dryRun: boolean;
  affectedUsers: number;
  counts: ResetCounts;
}

interface RunOptions {
  weekKey: string;
  triggeredBy: ResetTrigger;
  /** true — weeklyResetExempt belgisi hisobga olinmaydi (faqat "initial-launch"). */
  includeExempt: boolean;
  dryRun?: boolean;
  adminId?: string;
  now?: Date;
  /** Faqat shu foydalanuvchi (exempt belgisi ahamiyatsiz) — "tester-reset" / admin nollashi. */
  userId?: string;
  /**
   * Bir martalik to'liq nollash: hamma (exempt ham) barcha qadamlarda, shu jumladan
   * video/kalit so'zlar progressi, yakuniy imtihon va sertifikatlar.
   */
  full?: boolean;
  /** Qaysi qadamlar (standart — legacy). */
  profile?: ResetProfile;
  /** Faqat shu vaqtdan OLDIN yaratilgan natijalar arxivlanadi (rejali chegara). */
  cutoff?: Date;
}

export const TESTER_WEEK_KEY = "tester-reset";
/** Tester akkaunti nomi (ism, familiya yoki login, katta-kichik harf farqsiz). */
const TESTER_NAME = "tester";

export interface TesterCandidate {
  id: string;
  firstName: string | null;
  lastName: string | null;
  login: string | null;
  /** Telefonning oxirgi 4 raqami. */
  phoneLast4: string | null;
  exact: boolean;
}

/** Shu vaqtdan eski "running" — uzilib qolgan deb hisoblanadi va qayta olinadi. */
const STALE_RUNNING_MS = 15 * 60_000;
const ZERO: ResetCounts = {
  topicTests: 0,
  randomTests: 0,
  answers: 0,
  aiInsights: 0,
  videoProgress: 0,
  keywordReviews: 0,
  keywordViews: 0,
  flowEnabled: 0,
  finalExams: 0,
  certificates: 0,
};

/** Ishtirokchi foydalanuvchilar sharti (SQL): exempt bo'lmaganlar yoki hammasi. */
function userFilter(alias: string, includeExempt: boolean): Prisma.Sql {
  return includeExempt
    ? Prisma.empty
    : Prisma.sql`AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = ${Prisma.raw(`${alias}."userId"`)} AND u."weeklyResetExempt")`;
}

type Scope = Pick<RunOptions, "includeExempt" | "userId" | "full" | "profile" | "cutoff">;

/** Profil bo'yicha bajariladigan qadamlar. */
function stepsOf(o: Scope) {
  const profile = o.full ? "legacy" : (o.profile ?? "legacy");
  const results = profile !== "exam";
  return {
    topic: results,
    random: profile !== "daily",
    answers: results,
    insights: results,
    progress: results,
    finalExams: Boolean(o.full) || profile === "exam",
    certificates: Boolean(o.full),
  };
}

/** Rejali chegara: undan keyin yaratilgan yozuvlar shu reset'ga kirmaydi. */
function cutoffFilter(alias: string, column: string, o: Scope): Prisma.Sql {
  return o.cutoff ? Prisma.sql`AND ${Prisma.raw(`${alias}."${column}"`)} < ${o.cutoff}` : Prisma.empty;
}

/** Natijalar (testlar, javoblar, AI xulosa): bitta foydalanuvchi yoki umumiy filtr. */
function scopeFilter(alias: string, o: Scope): Prisma.Sql {
  if (o.userId) return Prisma.sql`AND ${Prisma.raw(`${alias}."userId"`)} = ${o.userId}`;
  return userFilter(alias, o.includeExempt || Boolean(o.full));
}

/** Video/kalit so'zlar progressi va oqim bayrog'i: exempt akkauntga faqat to'liq nollashda tegiladi. */
function progressFilter(alias: string, o: Scope): Prisma.Sql {
  if (o.userId) return Prisma.sql`AND ${Prisma.raw(`${alias}."userId"`)} = ${o.userId}`;
  return userFilter(alias, Boolean(o.full));
}

/** Video progressi bor (nollanadigan) LessonProgress yozuvi. */
const VIDEO_HAS_PROGRESS = Prisma.sql`(p."maxPosition" > 0 OR p."watchedSeconds" > 0 OR p."lastPosition" > 0 OR p."completedAt" IS NOT NULL)`;

/**
 * Foydalanuvchi so'rovi ichidagi catch-up shuncha kutiladi; reset uzoqroq cho'zilsa
 * so'rov hozirgi holat bilan davom etadi, reset esa fonda (waitUntil) tugaydi.
 * Tranzaksiya limiti 120 s — Vercel funksiyasi limitidan (300 s) kichik.
 */
export const CATCHUP_BUDGET_MS = 8_000;

/** Javobdan keyin ham davom etadigan ish (Vercel'da waitUntil, boshqa joyda oddiy promise). */
function runInBackground(task: Promise<unknown>): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { waitUntil } = require("@vercel/functions") as typeof import("@vercel/functions");
    waitUntil(task);
  } catch {
    void task;
  }
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Yakuniy imtihon faol urinishlarini reset'dan oldin yopish (FinalExamService ro'yxatdan o'tkazadi). */
export type ExamCloser = (kind: ScheduledKind, cutoff: Date, now: Date) => Promise<void>;

/** "Bir foydalanuvchi" yangilanishlari umumiy jadval/holatga ta'sir qilmaydi. */
const GLOBAL_RESET = { userId: null } satisfies Prisma.WeeklyResetWhereInput;

@Injectable()
export class WeeklyResetService implements OnApplicationBootstrap {
  private readonly log = new Logger("WeeklyReset");
  /** Shu instansiyada tekshirilgan oxirgi hafta (catch-up har so'rovda bazaga bormasin). */
  private checkedWeekKey: string | null = null;
  private catchUpRunning: Promise<unknown> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  // ── Ishga tushirish nuqtalari ──

  /** Deploy'dan keyingi birinchi ishga tushish: bir martalik "initial-launch". Xato ilovani qulatmaydi. */
  async onApplicationBootstrap(): Promise<void> {
    if (process.env.INITIAL_RESET_ON_DEPLOY === "true") {
      try {
        await this.runInitialIfNeeded();
      } catch (err) {
        // Masalan, migratsiya hali bajarilmagan (jadval yo'q) — keyingi ishga tushishda qayta uriniladi.
        this.log.error(`initial-launch bajarilmadi: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (process.env.TESTER_RESET_ON_DEPLOY === "true") {
      try {
        await this.runTesterResetIfNeeded();
      } catch (err) {
        this.log.error(`tester-reset bajarilmadi: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /** "tester" nomzodlari: aniq mos (ism/familiya/login = "tester") va o'xshashlari (ichida "tester"). */
  async testerCandidates(): Promise<TesterCandidate[]> {
    const like = { contains: TESTER_NAME, mode: "insensitive" as const };
    const rows = await this.prisma.user.findMany({
      where: { OR: [{ firstName: like }, { lastName: like }, { login: like }] },
      select: { id: true, firstName: true, lastName: true, login: true, phone: true },
      orderBy: { createdAt: "asc" },
      take: 50,
    });
    const isTester = (v: string | null) => (v ?? "").trim().toLowerCase() === TESTER_NAME;
    return rows.map((u) => ({
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      login: u.login,
      phoneLast4: u.phone ? u.phone.slice(-4) : null,
      exact: isTester(u.firstName) || isTester(u.lastName) || isTester(u.login),
    }));
  }

  /**
   * Bir martalik "tester-reset": aynan BITTA "tester" akkaunti topilsa — uning
   * barcha natijalari, video va kalit so'zlar progressi arxivlanib nollanadi va
   * yangi oqim yoqiladi. Bir nechta yoki umuman topilmasa — hech narsa
   * qilinmaydi (nomzodlar logga yoziladi). Idempotent: "tester-reset" yozuvi
   * "done" bo'lsa qayta bajarilmaydi.
   */
  async runTesterResetIfNeeded(now = new Date()): Promise<{ result: ResetResult | null; candidates: TesterCandidate[] }> {
    const existing = await this.prisma.weeklyReset.findUnique({ where: { weekKey: TESTER_WEEK_KEY }, select: { status: true } });
    if (existing?.status === "done") return { result: null, candidates: [] };
    const candidates = await this.testerCandidates();
    const exact = candidates.filter((c) => c.exact);
    if (exact.length !== 1) {
      const list = candidates.map((c) => `${c.id} (${[c.firstName, c.lastName].filter(Boolean).join(" ") || c.login || "-"}, …${c.phoneLast4 ?? "----"})`).join("; ");
      this.log.warn(`tester-reset: aniq mos akkauntlar soni ${exact.length} (1 bo'lishi kerak) — hech narsa qilinmadi. Nomzodlar: ${list || "yo'q"}`);
      return { result: null, candidates };
    }
    const result = await this.run({ weekKey: TESTER_WEEK_KEY, triggeredBy: "tester", includeExempt: true, userId: exact[0].id, now });
    if (!result.skipped) this.log.log(`tester-reset: ${exact[0].id} — ${JSON.stringify(result.counts)}`);
    return { result, candidates };
  }

  /** Admin "Progressni to'liq nolga tushirish" — bitta foydalanuvchi (exempt bo'lsa ham). */
  resetUser(userId: string, adminId: string, dryRun: boolean, now = new Date()): Promise<ResetResult> {
    return this.run({ weekKey: `user-${now.toISOString()}`, triggeredBy: "user", includeExempt: true, userId, adminId, dryRun, now });
  }

  /** Doimiy ishlaydigan serverda (VPS). Vercel serverless'da ishonchli emas — u yerda Vercel Cron. */
  @Cron(RESET_CRON, { name: "weekly-reset", timeZone: RESET_SCHEDULE.timeZone })
  async scheduled(): Promise<void> {
    try {
      await this.runWeekly("cron");
    } catch (err) {
      this.log.error(`Haftalik yangilanish xatosi: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Oxirgi shanba 22:00 uchun haftalik yangilanish (bajarilmagan va boshqa nollash qoplamagan bo'lsa). */
  async runWeekly(triggeredBy: "cron" | "catchup", now = new Date()): Promise<ResetResult> {
    const boundary = lastResetBoundary(now);
    const weekKey = weekKeyOf(boundary);
    // Yangi jadval faol — eski shanba 22:00 reset'i o'chiq (ikki marta nollanmasligi uchun).
    if (isScheduleActive(now) || !isScheduledBoundary(boundary) || (await this.coverIfResetSince(boundary, weekKey, triggeredBy, now))) {
      return { weekKey, skipped: true, dryRun: false, affectedUsers: 0, counts: { ...ZERO } };
    }
    return this.run({ weekKey, triggeredBy, includeExempt: false, now });
  }

  /**
   * Chegaradan keyin boshqa umumiy nollash (qo'lda, to'liq, initial) bajarilgan
   * bo'lsa — natijalar allaqachon yangi: shu hafta "covered" deb yoziladi va
   * qayta bajarilmaydi (catch-up ortiqcha nollamasligi uchun).
   */
  private async coverIfResetSince(boundary: Date, weekKey: string, triggeredBy: ResetTrigger, now: Date): Promise<boolean> {
    const later = await this.prisma.weeklyReset.findFirst({
      where: { ...GLOBAL_RESET, status: "done", startedAt: { gte: boundary }, weekKey: { not: weekKey } },
      select: { weekKey: true },
    });
    if (!later) return false;
    await this.prisma.weeklyReset.createMany({
      data: [{ weekKey, status: "covered", triggeredBy, startedAt: now, finishedAt: now }],
      skipDuplicates: true,
    });
    this.log.log(`${weekKey}: ${later.weekKey} chegaradan keyin bajarilgan — haftalik yangilanish o'tkazib yuborildi`);
    return true;
  }

  /**
   * Catch-up: server uxlab qolgan yoki cron kechikkan bo'lsa, birinchi so'rovda
   * bajariladi. Faqat tizim ishga tushirilgan bo'lsa (kamida bitta yangilanish
   * yozuvi bor) — aks holda yangi versiya deploy bo'lishi bilan kutilmagan
   * yangilanish bo'lib ketmasligi uchun.
   */
  async catchUp(now = new Date()): Promise<void> {
    const boundary = lastResetBoundary(now);
    const weekKey = weekKeyOf(boundary);
    if (this.checkedWeekKey === weekKey) return;
    // Yangi jadval faol — eski catch-up hech narsa qilmaydi (o'rniga catchUpScheduled).
    if (isScheduleActive(now)) return;
    // Jadval kuchga kirgunga qadar (masalan, dushanba → shanba almashgan hafta) — hech narsa.
    if (!isScheduledBoundary(boundary)) {
      this.checkedWeekKey = weekKey;
      return;
    }
    if (this.catchUpRunning) {
      await this.catchUpRunning;
      return;
    }
    this.catchUpRunning = (async () => {
      try {
        const [initialized, current] = await Promise.all([
          this.prisma.weeklyReset.count({ where: { status: { in: ["done", "covered"] }, ...GLOBAL_RESET } }),
          this.prisma.weeklyReset.findUnique({ where: { weekKey }, select: { status: true } }),
        ]);
        if (!initialized) return;
        if (current && (current.status === "done" || current.status === "covered")) {
          this.checkedWeekKey = weekKey;
          return;
        }
        const res = await this.runWeekly("catchup", now);
        if (!res.skipped || (await this.isSettled(weekKey))) this.checkedWeekKey = weekKey;
      } catch (err) {
        this.log.error(`catch-up xatosi: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        this.catchUpRunning = null;
      }
    })();
    await this.catchUpRunning;
  }

  /**
   * "initial-launch": barcha foydalanuvchilar (exempt ham) bir marta. Keyin
   * joriy hafta "covered" deb belgilanadi — catch-up o'tgan dushanbani qayta bajarmaydi.
   */
  async runInitialIfNeeded(now = new Date()): Promise<ResetResult | null> {
    const existing = await this.prisma.weeklyReset.findUnique({ where: { weekKey: INITIAL_WEEK_KEY }, select: { status: true } });
    if (existing?.status === "done") return null;
    const res = await this.run({ weekKey: INITIAL_WEEK_KEY, triggeredBy: "initial", includeExempt: true, now });
    if (!res.skipped) {
      const finished = await this.prisma.weeklyReset.findUnique({ where: { weekKey: INITIAL_WEEK_KEY }, select: { finishedAt: true } });
      await this.prisma.weeklyReset.createMany({
        data: [
          {
            weekKey: weekKeyOf(lastResetBoundary(now)),
            status: "covered",
            triggeredBy: "initial",
            startedAt: finished?.finishedAt ?? now,
            finishedAt: finished?.finishedAt ?? now,
          },
        ],
        skipDuplicates: true,
      });
      this.log.log(`initial-launch: ${res.affectedUsers} ta foydalanuvchi, ${JSON.stringify(res.counts)}`);
    }
    return res;
  }

  private async isSettled(weekKey: string): Promise<boolean> {
    const row = await this.prisma.weeklyReset.findUnique({ where: { weekKey }, select: { status: true } });
    return row?.status === "done" || row?.status === "covered";
  }

  /**
   * Bir martalik TO'LIQ nollash: hamma foydalanuvchi (weeklyResetExempt ham) —
   * mavzu testlari, random testlar, javoblar, AI xulosa, video va kalit so'zlar
   * progressi, yakuniy imtihon urinishlari va sertifikatlar (arxivlanadi,
   * kabinetdan yashiriladi). Idempotent: shu `weekKey` "done" bo'lsa — skipped.
   * dryRun — faqat sanaydi. Deploy'da avtomatik ishlamaydi.
   */
  fullReset(opts: { dryRun: boolean; adminId?: string; weekKey?: string; now?: Date }): Promise<ResetResult> {
    return this.run({
      weekKey: opts.weekKey ?? FULL_RESET_KEY,
      triggeredBy: "full",
      includeExempt: true,
      full: true,
      dryRun: opts.dryRun,
      adminId: opts.adminId,
      now: opts.now,
    });
  }

  /** Shu kalit bilan nollash allaqachon bajarilganmi (dryRun hisobotida ko'rsatish uchun). */
  async resetState(weekKey: string) {
    return this.prisma.weeklyReset.findUnique({ where: { weekKey }, select: { status: true, startedAt: true, finishedAt: true, affectedUsers: true } });
  }

  /** Admin "Hozir yangilash" (exempt'larga tegmaydi). */
  manual(adminId: string, dryRun: boolean, now = new Date()): Promise<ResetResult> {
    if (isScheduleActive(now)) {
      throw new ConflictException({
        statusCode: 409,
        code: "LEGACY_RESET_DISABLED",
        message: "Yangi jadval faol: \"Imtihon reset\" yoki \"Kunlik reset\" dan foydalaning",
      });
    }
    return this.run({ weekKey: manualWeekKey(now), triggeredBy: "manual", includeExempt: false, dryRun, adminId, now });
  }

  // ── Yangi jadval: shanba 01:00 "exam" va dushanba 22:00 "daily" (weekly-schedule.ts) ──

  private examCloser: ExamCloser | null = null;
  /** Shu instansiyada bajarilgani tasdiqlangan rejali kalitlar (har so'rovda bazaga bormaslik uchun). */
  private readonly checkedScheduled = new Set<string>();
  private scheduledRunning: Promise<void> | null = null;

  registerExamCloser(closer: ExamCloser): void {
    this.examCloser = closer;
  }

  @Cron(EXAM_RESET_CRON, { name: "exam-week-reset", timeZone: WEEKLY_SCHEDULE.timeZone })
  async scheduledExamCron(): Promise<void> {
    await this.runScheduledDue("cron").catch((err) => this.log.error(`exam reset (cron) xatosi: ${errorText(err)}`));
  }

  @Cron(DAILY_RESET_CRON, { name: "daily-reset", timeZone: WEEKLY_SCHEDULE.timeZone })
  async scheduledDailyCron(): Promise<void> {
    await this.runScheduledDue("cron").catch((err) => this.log.error(`daily reset (cron) xatosi: ${errorText(err)}`));
  }

  /** Bajarilishi kerak bo'lgan rejali chegaralar (eskisi avval). Jadval o'chiq bo'lsa — bo'sh. */
  private dueList(now: Date): { kind: ScheduledKind; boundary: Date; weekKey: string }[] {
    const start = scheduleStart();
    return (["exam", "daily"] as const)
      .map((kind) => ({ kind, boundary: dueBoundary(kind, now, start) }))
      .filter((d): d is { kind: ScheduledKind; boundary: Date } => d.boundary !== null)
      .sort((a, b) => a.boundary.getTime() - b.boundary.getTime())
      .map((d) => ({ ...d, weekKey: scheduledKey(d.kind, d.boundary) }));
  }

  /**
   * Cron va catch-up: ikkala profilning oxirgi chegarasi bajarilmagan bo'lsa — bajaradi.
   * Idempotent (weekKey). Bitta profil xatosi ikkinchisini to'xtatmaydi; oxirida xato tashlanadi.
   */
  async runScheduledDue(triggeredBy: "cron" | "catchup", now = new Date()): Promise<ResetResult[]> {
    const results: ResetResult[] = [];
    const errors: string[] = [];
    for (const d of this.dueList(now)) {
      try {
        results.push(await this.runScheduled(d.kind, d.boundary, triggeredBy, now));
      } catch (err) {
        errors.push(`${d.weekKey}: ${errorText(err)}`);
      }
    }
    if (errors.length) throw new Error(errors.join("; "));
    return results;
  }

  private async runScheduled(kind: ScheduledKind, boundary: Date, triggeredBy: "cron" | "catchup", now: Date): Promise<ResetResult> {
    const weekKey = scheduledKey(kind, boundary);
    const skipped = { weekKey, skipped: true, dryRun: false, affectedUsers: 0, counts: { ...ZERO } };
    if (await this.isSettled(weekKey)) return skipped;
    if (await this.coverScheduled(kind, boundary, weekKey, triggeredBy, now)) return skipped;
    await this.closeExams(kind, boundary, now);
    return this.run({ weekKey, triggeredBy, includeExempt: false, profile: kind, cutoff: boundary, now });
  }

  /** Chegaradan keyin to'liq nollash yoki shu profilning qo'lda reset'i bajarilgan — "covered". */
  private async coverScheduled(kind: ScheduledKind, boundary: Date, weekKey: string, triggeredBy: ResetTrigger, now: Date): Promise<boolean> {
    const later = await this.prisma.weeklyReset.findFirst({
      where: { ...GLOBAL_RESET, status: "done", startedAt: { gte: boundary }, OR: [{ triggeredBy: "full" }, { weekKey: { startsWith: `manual-${kind}-` } }] },
      select: { weekKey: true },
    });
    if (!later) return false;
    await this.prisma.weeklyReset.createMany({ data: [{ weekKey, status: "covered", triggeredBy, startedAt: now, finishedAt: now }], skipDuplicates: true });
    this.log.log(`${weekKey}: ${later.weekKey} chegaradan keyin bajarilgan — o'tkazib yuborildi`);
    return true;
  }

  private async closeExams(kind: ScheduledKind, cutoff: Date, now: Date): Promise<void> {
    if (this.examCloser) await this.examCloser(kind, cutoff, now);
  }

  /**
   * Foydalanuvchi so'rovi ichidagi catch-up (imtihon/random overview va start,
   * /meta/reset-status). HECH QACHON xato tashlamaydi: xato logga yoziladi, so'rov
   * hozirgi soat bo'yicha davom etadi. Bir instansiyada bitta reset (promise), bazada —
   * acquire (weekKey "running"). `budgetMs` dan uzoq cho'zilsa — kutmasdan qaytadi.
   */
  async safeCatchUp(now = new Date(), budgetMs = CATCHUP_BUDGET_MS): Promise<void> {
    try {
      const due = this.dueList(now);
      if (due.every((d) => this.checkedScheduled.has(d.weekKey))) return;
      if (!this.scheduledRunning) {
        this.scheduledRunning = (async () => {
          try {
            await this.runScheduledDue("catchup", now);
          } catch (err) {
            this.log.error(`catch-up (jadval) xatosi: ${errorText(err)}`);
          }
          for (const d of due) {
            if (await this.isSettled(d.weekKey).catch(() => false)) this.checkedScheduled.add(d.weekKey);
          }
        })().finally(() => {
          this.scheduledRunning = null;
        });
        runInBackground(this.scheduledRunning);
      }
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([this.scheduledRunning, new Promise<void>((resolve) => (timer = setTimeout(resolve, budgetMs)))]);
      if (timer) clearTimeout(timer);
    } catch (err) {
      this.log.error(`catch-up (jadval) xatosi: ${errorText(err)}`);
    }
  }

  /** Admin: profilni qo'lda bajarish (yoki dryRun — faqat sanash). Real bajarish faqat jadval faol bo'lganda. */
  async manualScheduled(kind: ScheduledKind, adminId: string, dryRun: boolean, now = new Date()): Promise<ResetResult> {
    const opts: RunOptions = { weekKey: manualScheduledKey(kind, now), triggeredBy: "manual", includeExempt: false, profile: kind, cutoff: now, dryRun, adminId, now };
    if (dryRun) return this.run(opts);
    if (!isScheduleActive(now)) {
      throw new ConflictException({ statusCode: 409, code: "SCHEDULE_NOT_ACTIVE", message: "Yangi jadval hali kuchga kirmagan (WEEKLY_SCHEDULE_START)" });
    }
    await this.closeExams(kind, now, now);
    return this.run(opts);
  }

  /** Admin: jadval holati, imtihon oynasi, keyingi va oxirgi reset'lar. */
  async scheduleState(now = new Date()) {
    const start = scheduleStart();
    const active = isScheduleActive(now, start);
    // Jadval hali boshlanmagan bo'lsa — boshlanishdan keyingi (yoki aynan o'sha) birinchi chegara.
    const from = start && !active ? new Date(start.getTime() - 1) : now;
    const lastOf = (kind: ScheduledKind) =>
      this.prisma.weeklyReset.findFirst({
        where: { ...GLOBAL_RESET, OR: [{ weekKey: { startsWith: `${kind}-` } }, { weekKey: { startsWith: `manual-${kind}-` } }] },
        orderBy: { startedAt: "desc" },
        select: { weekKey: true, status: true, triggeredBy: true, startedAt: true, finishedAt: true, affectedUsers: true, counts: true, error: true },
      });
    const [lastExam, lastDaily] = await Promise.all([lastOf("exam"), lastOf("daily")]);
    const window = examWindow(now, start);
    return {
      serverNow: now.toISOString(),
      configured: start !== null,
      start: start?.toISOString() ?? null,
      active,
      legacyDisabled: active,
      window: { ...window, opensAt: window.opensAt?.toISOString() ?? null, closesAt: window.closesAt?.toISOString() ?? null },
      next: start ? { exam: nextBoundary("exam", from).toISOString(), daily: nextBoundary("daily", from).toISOString() } : null,
      last: { exam: lastExam, daily: lastDaily },
    };
  }

  // ── Asosiy amal ──

  async run(opts: RunOptions): Promise<ResetResult> {
    const now = opts.now ?? new Date();
    if (opts.dryRun) {
      const preview = await this.preview(opts);
      return { weekKey: opts.weekKey, skipped: false, dryRun: true, ...preview };
    }
    if (!(await this.acquire(opts, now))) {
      return { weekKey: opts.weekKey, skipped: true, dryRun: false, affectedUsers: 0, counts: { ...ZERO } };
    }
    try {
      const result = await this.prisma.$transaction(
        async (tx) => {
          const users = await this.affectedUserIds(tx, opts);
          const st = stepsOf(opts);
          // Har tur: avval arxiv, keyin belgilash/nollash. Istalgan qadam xatosi — butun tranzaksiya qaytadi.
          const topicTests = st.topic ? await this.archiveTopicTests(tx, opts, now) : 0;
          const randomTests = st.random ? await this.archiveRandomTests(tx, opts, now) : 0;
          const answers = st.answers ? await this.archiveAnswers(tx, opts, now) : 0;
          const aiInsights = st.insights ? await this.archiveInsights(tx, opts, now) : 0;
          const videoProgress = st.progress ? await this.archiveVideoProgress(tx, opts, now) : 0;
          const { keywordReviews, keywordViews } = st.progress ? await this.archiveKeywordsProgress(tx, opts, now) : { keywordReviews: 0, keywordViews: 0 };
          const flowEnabled = st.progress ? await this.enableFlow(tx, opts, now) : 0;
          const finalExams = st.finalExams ? await this.archiveFinalExams(tx, opts, now) : 0;
          const certificates = st.certificates ? await this.archiveCertificates(tx, opts, now) : 0;
          return {
            affectedUsers: users,
            counts: { topicTests, randomTests, answers, aiInsights, videoProgress, keywordReviews, keywordViews, flowEnabled, finalExams, certificates },
          };
        },
        { timeout: opts.full ? 300_000 : 120_000, maxWait: 10_000 },
      );
      await this.prisma.weeklyReset.update({
        where: { weekKey: opts.weekKey },
        data: { status: "done", finishedAt: new Date(), affectedUsers: result.affectedUsers, counts: result.counts as unknown as Prisma.InputJsonValue },
      });
      this.log.log(`${opts.weekKey} (${opts.triggeredBy}): ${result.affectedUsers} ta foydalanuvchi, ${JSON.stringify(result.counts)}`);
      return { weekKey: opts.weekKey, skipped: false, dryRun: false, ...result };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.weeklyReset
        .update({ where: { weekKey: opts.weekKey }, data: { status: "failed", finishedAt: new Date(), error: message.slice(0, 500) } })
        .catch(() => undefined);
      throw err;
    }
  }

  /**
   * Idempotentlik: weekKey unikal. Yangi kalit — "running" yoziladi; "failed"
   * yoki uzilib qolgan "running" — qayta olinadi; "done"/"covered" — o'tkazib yuboriladi.
   */
  private async acquire(opts: RunOptions, now: Date): Promise<boolean> {
    try {
      await this.prisma.weeklyReset.create({
        data: { weekKey: opts.weekKey, status: "running", triggeredBy: opts.triggeredBy, startedAt: now, adminId: opts.adminId, userId: opts.userId ?? null },
      });
      return true;
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
    const taken = await this.prisma.weeklyReset.updateMany({
      where: {
        weekKey: opts.weekKey,
        OR: [{ status: "failed" }, { status: "running", startedAt: { lt: new Date(now.getTime() - STALE_RUNNING_MS) } }],
      },
      data: { status: "running", triggeredBy: opts.triggeredBy, startedAt: now, finishedAt: null, error: null, adminId: opts.adminId },
    });
    return taken.count > 0;
  }

  /** dryRun: nechta foydalanuvchi va yozuv ta'sirlanadi — hech narsa o'zgarmaydi. */
  async preview(o: Scope): Promise<{ affectedUsers: number; counts: ResetCounts }> {
    const n = (rows: { n: bigint }[]) => Number(rows[0]?.n ?? 0);
    const st = stepsOf(o);
    const count = (on: boolean, q: () => Promise<{ n: bigint }[]>) => (on ? q().then(n) : Promise.resolve(0));
    const [topicTests, randomTests, answers, aiInsights, videoProgress, keywordReviews, keywordViews, flowEnabled, finalExams, certificates, users] = await Promise.all([
      count(st.topic, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "TopicTestAttempt" a WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "createdAt", o)} ${scopeFilter("a", o)}`),
      count(st.random, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "RandomTestAttempt" a WHERE a."archivedAt" IS NULL AND a."status" <> 'in_progress' ${cutoffFilter("a", "startedAt", o)} ${scopeFilter("a", o)}`),
      count(st.answers, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "AnswerLog" a WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "createdAt", o)} ${scopeFilter("a", o)}`),
      count(st.insights, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "AiStudentInsight" a WHERE TRUE ${scopeFilter("a", o)}`),
      count(st.progress, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "LessonProgress" p WHERE ${VIDEO_HAS_PROGRESS} ${progressFilter("p", o)}`),
      count(st.progress, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "KeywordReview" k WHERE TRUE ${progressFilter("k", o)}`),
      count(st.progress, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "TopicKeywordsView" k WHERE TRUE ${progressFilter("k", o)}`),
      count(st.progress, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM (SELECT id AS "userId", "topicFlowGatingEnabled" FROM "User") x WHERE NOT x."topicFlowGatingEnabled" ${progressFilter("x", o)}`),
      count(st.finalExams, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "FinalExamAttempt" a WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "startedAt", o)} ${scopeFilter("a", o)}`),
      count(st.certificates, () => this.prisma.$queryRaw`SELECT COUNT(*) AS n FROM "Certificate" a WHERE a."archivedAt" IS NULL ${scopeFilter("a", o)}`),
      this.affectedUserIds(this.prisma, o),
    ]);
    return {
      affectedUsers: users,
      counts: { topicTests, randomTests, answers, aiInsights, videoProgress, keywordReviews, keywordViews, flowEnabled, finalExams, certificates },
    };
  }

  private async affectedUserIds(db: Prisma.TransactionClient | PrismaService, o: Scope): Promise<number> {
    const st = stepsOf(o);
    const results: Prisma.Sql[] = [];
    if (st.topic) results.push(Prisma.sql`SELECT a."userId" FROM "TopicTestAttempt" a WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "createdAt", o)}`);
    if (st.random) results.push(Prisma.sql`SELECT a."userId" FROM "RandomTestAttempt" a WHERE a."archivedAt" IS NULL AND a."status" <> 'in_progress' ${cutoffFilter("a", "startedAt", o)}`);
    if (st.answers) results.push(Prisma.sql`SELECT a."userId" FROM "AnswerLog" a WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "createdAt", o)}`);
    if (st.finalExams) results.push(Prisma.sql`SELECT a."userId" FROM "FinalExamAttempt" a WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "startedAt", o)}`);
    if (st.certificates) results.push(Prisma.sql`SELECT a."userId" FROM "Certificate" a WHERE a."archivedAt" IS NULL`);
    const parts: Prisma.Sql[] = [];
    if (results.length) parts.push(Prisma.sql`SELECT r."userId" FROM (${Prisma.join(results, " UNION ")}) r WHERE TRUE ${scopeFilter("r", o)}`);
    if (st.progress) {
      parts.push(Prisma.sql`
        SELECT g."userId" FROM (
          SELECT p."userId" FROM "LessonProgress" p WHERE ${VIDEO_HAS_PROGRESS}
          UNION SELECT "userId" FROM "KeywordReview"
          UNION SELECT "userId" FROM "TopicKeywordsView"
        ) g WHERE TRUE ${progressFilter("g", o)}`);
    }
    if (!parts.length) return 0;
    const rows = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(DISTINCT x."userId") AS n FROM (${Prisma.join(parts, " UNION ")}) x`;
    return Number(rows[0]?.n ?? 0);
  }

  // Har bir qadam: INSERT ... SELECT (nusxa) → UPDATE (belgilash). Soni teng bo'lishi shart.

  async archiveTopicTests(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<number> {
    const archived = await tx.$executeRaw`
      INSERT INTO "WeeklyResultArchive" ("id", "userId", "kind", "sourceId", "weekKey", "data", "sourceCreatedAt", "archivedAt")
      SELECT gen_random_uuid()::text, a."userId", 'topic_test', a."id", ${o.weekKey},
        jsonb_build_object('topicSlug', t."slug", 'topicTitle', t."title", 'correct', a."correct", 'total', a."total", 'percent', a."percent", 'createdAt', a."createdAt"),
        a."createdAt", ${now}
      FROM "TopicTestAttempt" a JOIN "Topic" t ON t."id" = a."topicId"
      WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "createdAt", o)} ${scopeFilter("a", o)}`;
    const cleared = await tx.$executeRaw`
      UPDATE "TopicTestAttempt" a SET "archivedAt" = ${now}, "archiveWeekKey" = ${o.weekKey}
      WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "createdAt", o)} ${scopeFilter("a", o)}`;
    return this.same("topic_test", archived, cleared);
  }

  /** Tugallanmagan random test arxivlanmaydi — tugagach yangi hafta hisobiga yoziladi. */
  async archiveRandomTests(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<number> {
    const archived = await tx.$executeRaw`
      INSERT INTO "WeeklyResultArchive" ("id", "userId", "kind", "sourceId", "weekKey", "data", "sourceCreatedAt", "archivedAt")
      SELECT gen_random_uuid()::text, a."userId", 'random_test', a."id", ${o.weekKey},
        jsonb_build_object(
          'size', a."size", 'total', a."total", 'status', a."status", 'answered', a."answered", 'correct', a."correct", 'percent', a."percent",
          'startedAt', a."startedAt", 'finishedAt', a."finishedAt",
          'answers', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('position', r."position", 'questionId', r."questionId", 'selectedOptionId', r."selectedOptionId", 'correct', r."correct", 'answeredAt', r."answeredAt") ORDER BY r."position")
            FROM "RandomTestAnswer" r WHERE r."attemptId" = a."id"), '[]'::jsonb)),
        a."startedAt", ${now}
      FROM "RandomTestAttempt" a
      WHERE a."archivedAt" IS NULL AND a."status" <> 'in_progress' ${cutoffFilter("a", "startedAt", o)} ${scopeFilter("a", o)}`;
    const cleared = await tx.$executeRaw`
      UPDATE "RandomTestAttempt" a SET "archivedAt" = ${now}, "archiveWeekKey" = ${o.weekKey}
      WHERE a."archivedAt" IS NULL AND a."status" <> 'in_progress' ${cutoffFilter("a", "startedAt", o)} ${scopeFilter("a", o)}`;
    return this.same("random_test", archived, cleared);
  }

  async archiveAnswers(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<number> {
    const archived = await tx.$executeRaw`
      INSERT INTO "WeeklyResultArchive" ("id", "userId", "kind", "sourceId", "weekKey", "data", "sourceCreatedAt", "archivedAt")
      SELECT gen_random_uuid()::text, a."userId", 'answer', a."id", ${o.weekKey},
        jsonb_build_object('questionId', a."questionId", 'correct', a."correct", 'createdAt', a."createdAt"),
        a."createdAt", ${now}
      FROM "AnswerLog" a
      WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "createdAt", o)} ${scopeFilter("a", o)}`;
    const cleared = await tx.$executeRaw`
      UPDATE "AnswerLog" a SET "archivedAt" = ${now}, "archiveWeekKey" = ${o.weekKey}
      WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "createdAt", o)} ${scopeFilter("a", o)}`;
    return this.same("answer", archived, cleared);
  }

  /** AI xulosa eski natijalarga asoslangan — nusxasi arxivga, o'zi o'chiriladi (keyin yangidan tuziladi). */
  async archiveInsights(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<number> {
    const archived = await tx.$executeRaw`
      INSERT INTO "WeeklyResultArchive" ("id", "userId", "kind", "sourceId", "weekKey", "data", "sourceCreatedAt", "archivedAt")
      SELECT gen_random_uuid()::text, a."userId", 'ai_insight', a."userId" || ':' || ${o.weekKey}, ${o.weekKey},
        jsonb_build_object('locale', a."locale", 'content', a."content", 'basedOnAttemptAt', a."basedOnAttemptAt", 'updatedAt', a."updatedAt"),
        a."createdAt", ${now}
      FROM "AiStudentInsight" a
      WHERE TRUE ${scopeFilter("a", o)}`;
    const cleared = await tx.$executeRaw`DELETE FROM "AiStudentInsight" a WHERE TRUE ${scopeFilter("a", o)}`;
    return this.same("ai_insight", archived, cleared);
  }

  /**
   * Video progressi: nusxa arxivga ("video_progress"), keyin yozuv joyida
   * nollanadi (foiz, joy, "ko'rildi"). firstCompletedAt saqlanadi — u faqat
   * yakuniy imtihon qulfi va boshlangan testni tugatish uchun, testni ochmaydi.
   */
  async archiveVideoProgress(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<number> {
    const archived = await tx.$executeRaw`
      INSERT INTO "WeeklyResultArchive" ("id", "userId", "kind", "sourceId", "weekKey", "data", "sourceCreatedAt", "archivedAt")
      SELECT gen_random_uuid()::text, p."userId", 'video_progress', p."id" || ':' || ${o.weekKey}, ${o.weekKey},
        jsonb_build_object(
          'lessonId', p."lessonId", 'maxPosition', p."maxPosition", 'watchedSeconds', p."watchedSeconds", 'lastPosition', p."lastPosition",
          'completedAt', p."completedAt", 'firstCompletedAt', p."firstCompletedAt", 'updatedAt', p."updatedAt"),
        p."createdAt", ${now}
      FROM "LessonProgress" p
      WHERE ${VIDEO_HAS_PROGRESS} ${progressFilter("p", o)}`;
    const cleared = await tx.$executeRaw`
      UPDATE "LessonProgress" p
      SET "maxPosition" = 0, "watchedSeconds" = 0, "lastPosition" = 0, "completedAt" = NULL, "lastReportAt" = ${now}, "updatedAt" = ${now}
      WHERE ${VIDEO_HAS_PROGRESS} ${progressFilter("p", o)}`;
    return this.same("video_progress", archived, cleared);
  }

  /**
   * Kalit so'zlar progressi: foydalanuvchi × mavzu bo'yicha bitta arxiv yozuvi
   * ("keywords_progress": nechta savolda "Tanishdim", "Tanishib chiqdim" vaqti),
   * keyin KeywordReview va TopicKeywordsView yozuvlari o'chiriladi. Soni tekshiriladi.
   */
  async archiveKeywordsProgress(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<{ keywordReviews: number; keywordViews: number }> {
    const groups = Prisma.sql`
      WITH r AS (
        SELECT k."userId", q."topicId", COUNT(*)::int AS reviewed, MAX(k."createdAt") AS "lastReviewedAt"
        FROM "KeywordReview" k JOIN "Question" q ON q."id" = k."questionId"
        WHERE TRUE ${progressFilter("k", o)}
        GROUP BY 1, 2
      ), v AS (
        SELECT k."userId", k."topicId", k."viewedAt" FROM "TopicKeywordsView" k WHERE TRUE ${progressFilter("k", o)}
      )
      SELECT COALESCE(r."userId", v."userId") AS "userId", COALESCE(r."topicId", v."topicId") AS "topicId",
        COALESCE(r.reviewed, 0) AS reviewed, r."lastReviewedAt", v."viewedAt"
      FROM r FULL OUTER JOIN v ON v."userId" = r."userId" AND v."topicId" = r."topicId"`;
    const [expected] = await tx.$queryRaw<{ groups: bigint; reviews: bigint | null; views: bigint }[]>`
      SELECT COUNT(*) AS groups, SUM(g.reviewed) AS reviews, COUNT(g."viewedAt") AS views FROM (${groups}) g`;
    const archived = await tx.$executeRaw`
      INSERT INTO "WeeklyResultArchive" ("id", "userId", "kind", "sourceId", "weekKey", "data", "sourceCreatedAt", "archivedAt")
      SELECT gen_random_uuid()::text, g."userId", 'keywords_progress', g."userId" || ':' || g."topicId" || ':' || ${o.weekKey}, ${o.weekKey},
        jsonb_build_object('topicSlug', t."slug", 'topicTitle', t."title", 'reviewedQuestions', g.reviewed, 'lastReviewedAt', g."lastReviewedAt", 'viewedAt', g."viewedAt"),
        COALESCE(g."viewedAt", g."lastReviewedAt", ${now}), ${now}
      FROM (${groups}) g JOIN "Topic" t ON t."id" = g."topicId"`;
    this.same("keywords_progress", Number(expected?.groups ?? 0), archived);
    const keywordReviews = await tx.$executeRaw`DELETE FROM "KeywordReview" k WHERE TRUE ${progressFilter("k", o)}`;
    const keywordViews = await tx.$executeRaw`DELETE FROM "TopicKeywordsView" k WHERE TRUE ${progressFilter("k", o)}`;
    this.same("keyword_review", Number(expected?.reviews ?? 0), keywordReviews);
    this.same("keyword_view", Number(expected?.views ?? 0), keywordViews);
    return { keywordReviews, keywordViews };
  }

  /** Yangi oqim (video → kalit so'zlar → test) yoqiladi; bitta foydalanuvchida — sahifasi jonli yangilanishi uchun vaqt ham. */
  async enableFlow(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<number> {
    if (o.userId) {
      const before = await tx.user.findUnique({ where: { id: o.userId }, select: { topicFlowGatingEnabled: true } });
      if (!before) throw new Error("Foydalanuvchi topilmadi");
      await tx.user.update({ where: { id: o.userId }, data: { topicFlowGatingEnabled: true, progressResetAt: now } });
      return before.topicFlowGatingEnabled ? 0 : 1;
    }
    if (o.full) return tx.$executeRaw`UPDATE "User" x SET "topicFlowGatingEnabled" = true WHERE NOT x."topicFlowGatingEnabled"`;
    return tx.$executeRaw`
      UPDATE "User" x SET "topicFlowGatingEnabled" = true
      WHERE NOT x."topicFlowGatingEnabled" AND NOT x."weeklyResetExempt"`;
  }

  /**
   * Yakuniy imtihon (faqat to'liq nollash): faol urinish yopiladi (EXPIRED),
   * barcha hisobga olinadigan urinishlar arxivga nusxalanadi ("final_exam") va
   * `archivedAt` qo'yiladi — kabinetda urinishlar, o'rtacha va natija nolga tushadi.
   */
  async archiveFinalExams(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<number> {
    // Zaxira: "exam" profilida faol urinishlar oldinroq baholanib yopilgan (beforeExamReset hook).
    await tx.$executeRaw`
      UPDATE "FinalExamAttempt" a SET "status" = 'EXPIRED', "finishedAt" = ${now}
      WHERE a."archivedAt" IS NULL AND a."status" = 'IN_PROGRESS' ${cutoffFilter("a", "startedAt", o)} ${scopeFilter("a", o)}`;
    const archived = await tx.$executeRaw`
      INSERT INTO "WeeklyResultArchive" ("id", "userId", "kind", "sourceId", "weekKey", "data", "sourceCreatedAt", "archivedAt")
      SELECT gen_random_uuid()::text, a."userId", 'final_exam', a."id", ${o.weekKey},
        jsonb_build_object(
          'type', a."type", 'status', a."status", 'totalQuestions', a."totalQuestions", 'correctCount', a."correctCount",
          'scorePercent', a."scorePercent", 'wrongCount', a."wrongCount", 'startedAt', a."startedAt", 'finishedAt', a."finishedAt"),
        a."startedAt", ${now}
      FROM "FinalExamAttempt" a
      WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "startedAt", o)} ${scopeFilter("a", o)}`;
    const cleared = await tx.$executeRaw`
      UPDATE "FinalExamAttempt" a SET "archivedAt" = ${now}
      WHERE a."archivedAt" IS NULL ${cutoffFilter("a", "startedAt", o)} ${scopeFilter("a", o)}`;
    return this.same("final_exam", archived, cleared);
  }

  /**
   * Sertifikatlar (faqat to'liq nollash): o'chirilmaydi — nusxa arxivga
   * ("certificate") va `archivedAt`: kabinetdagi "Sertifikatlar"da ko'rinmaydi,
   * admin arxivda ko'radi. Raqam bo'yicha ommaviy tekshiruv ishlayveradi.
   */
  async archiveCertificates(tx: Prisma.TransactionClient, o: RunOptions, now: Date): Promise<number> {
    const archived = await tx.$executeRaw`
      INSERT INTO "WeeklyResultArchive" ("id", "userId", "kind", "sourceId", "weekKey", "data", "sourceCreatedAt", "archivedAt")
      SELECT gen_random_uuid()::text, a."userId", 'certificate', a."id", ${o.weekKey},
        jsonb_build_object(
          'certificateNumber', a."certificateNumber", 'examType', a."examType", 'averagePercent', a."averagePercent",
          'attemptsCount', a."attemptsCount", 'fullName', a."fullName", 'issuedAt', a."issuedAt"),
        a."issuedAt", ${now}
      FROM "Certificate" a
      WHERE a."archivedAt" IS NULL ${scopeFilter("a", o)}`;
    const cleared = await tx.$executeRaw`
      UPDATE "Certificate" a SET "archivedAt" = ${now}, "archiveWeekKey" = ${o.weekKey}
      WHERE a."archivedAt" IS NULL ${scopeFilter("a", o)}`;
    return this.same("certificate", archived, cleared);
  }

  private same(kind: string, archived: number, cleared: number): number {
    if (archived !== cleared) throw new Error(`${kind}: arxivlangan (${archived}) va nollangan (${cleared}) soni teng emas`);
    return cleared;
  }

  // ── Holat (lenta va jonli yangilash) ──

  async status(user: { id: string; registered: boolean; exempt: boolean } | null, now = new Date()) {
    const active = isScheduleActive(now);
    if (active) await this.safeCatchUp(now);
    else await this.catchUp(now).catch((err) => this.log.error(`catch-up xatosi: ${errorText(err)}`));
    // Yangi jadvalda lenta va jonli yangilash — kunlik (dushanba 22:00) reset uchun.
    const weekKey = active ? scheduledKey("daily", lastBoundary("daily", now)) : weekKeyOf(lastResetBoundary(now));
    const [current, last, own] = await Promise.all([
      this.prisma.weeklyReset.findUnique({ where: { weekKey }, select: { status: true } }),
      this.prisma.weeklyReset.findFirst({
        // Exempt foydalanuvchiga faqat "initial-launch" va to'liq nollash tegadi.
        where: { status: "done", ...GLOBAL_RESET, ...(user?.exempt ? { OR: [{ weekKey: INITIAL_WEEK_KEY }, { triggeredBy: "full" }] } : {}) },
        orderBy: { finishedAt: "desc" },
        select: { finishedAt: true },
      }),
      // Shu foydalanuvchining alohida nollanishi (admin / tester-reset).
      user ? this.prisma.user.findUnique({ where: { id: user.id }, select: { progressResetAt: true } }) : Promise.resolve(null),
    ]);
    const times = [last?.finishedAt, own?.progressResetAt].filter((d): d is Date => d instanceof Date);
    const lastResetAt = times.length ? new Date(Math.max(...times.map((d) => d.getTime()))) : null;
    const exempt = Boolean(user?.exempt);
    return {
      serverNow: now.toISOString(),
      nextResetAt: (active ? nextBoundary("daily", now) : nextResetAt(now)).toISOString(),
      bannerFrom: (active ? dailyBannerFrom(now) : bannerFrom(now)).toISOString(),
      // Faqat tizimga kirgan (ro'yxatdan o'tgan) va exempt bo'lmagan foydalanuvchiga.
      bannerVisible:
        Boolean(user?.registered) &&
        !exempt &&
        (active ? isDailyBannerVisible(now, current?.status === "running") : isBannerVisible(now, current?.status === "running")),
      lastResetAt: lastResetAt?.toISOString() ?? null,
      exempt,
    };
  }
}

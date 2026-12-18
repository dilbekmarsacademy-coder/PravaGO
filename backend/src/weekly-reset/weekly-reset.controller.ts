import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, InternalServerErrorException, Param, Post, Query, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { SkipThrottle, Throttle } from "@nestjs/throttler";
import type { AdminUser } from "../admin/admin-request";
import { safeEqual } from "../admin/admin-config";
import { AdminGuard, CurrentAdmin, RequestIp, RequirePermission } from "../admin/admin.guard";
import type { RequestWithUser } from "../auth/session.middleware";
import { PrismaService } from "../prisma/prisma.service";
import { ArchiveUserParamDto, ArchiveWeekParamDto, ExemptDto, FullResetDto, ManualResetDto, ProgressResetDto, SCHEDULED_RESET_CONFIRM, ScheduledResetDto, WeekParamDto, WeekUsersQueryDto } from "./weekly-reset.dto";
import { WeeklyArchiveService } from "./weekly-archive.service";
import { WeeklyResetService } from "./weekly-reset.service";

/**
 * Ochiq holat: lenta va jonli yangilash uchun (klient 30–60 s da so'raydi).
 * Vaqt — server soati (Asia/Tashkent), mijoz soati ishlatilmaydi. Keshlanmaydi.
 */
@Controller("meta")
export class MetaController {
  constructor(
    private readonly reset: WeeklyResetService,
    private readonly prisma: PrismaService,
  ) {}

  @Get("reset-status")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async status(@Req() req: RequestWithUser) {
    const user = req.user
      ? await this.prisma.user.findUnique({ where: { id: req.user.id }, select: { id: true, registeredAt: true, type: true, weeklyResetExempt: true } })
      : null;
    return this.reset.status(
      user ? { id: user.id, registered: Boolean(user.registeredAt) || user.type === "CENTER", exempt: user.weeklyResetExempt } : null,
    );
  }
}

/**
 * Tashqi cron: Vercel Cron (backend/vercel.json, `Authorization: Bearer $CRON_SECRET`)
 * yoki boshqa servis (cron-job.org — `Bearer $RESET_CRON_SECRET`). Idempotent:
 * shu hafta bajarilgan bo'lsa — o'tkazib yuboriladi.
 */
@Controller("cron")
@SkipThrottle()
export class ResetCronController {
  constructor(private readonly reset: WeeklyResetService) {}

  /** Eski shanba 22:00 (0 17 * * 6 UTC). WEEKLY_SCHEDULE_START dan keyin — hech narsa qilmaydi (skipped). */
  @Get("weekly-reset")
  async run(@Headers("authorization") auth?: string) {
    assertCronAuth(auth);
    return this.reset.runWeekly("cron");
  }

  /** Shanba 01:00 Toshkent (0 20 * * 5 UTC). Ikkala profilning catch-up'i — idempotent. */
  @Get("exam-week-reset")
  async examWeek(@Headers("authorization") auth?: string) {
    assertCronAuth(auth);
    return this.scheduled();
  }

  /** Dushanba 22:00 Toshkent (0 17 * * 1 UTC). Ikkala profilning catch-up'i — idempotent. */
  @Get("daily-reset")
  async daily(@Headers("authorization") auth?: string) {
    assertCronAuth(auth);
    return this.scheduled();
  }

  private async scheduled() {
    try {
      return { results: await this.reset.runScheduledDue("cron") };
    } catch (err) {
      // Vercel loglarida ko'rinishi uchun 500; nollash bajarilmagan (tranzaksiya qaytgan), keyingi catch-up qayta uradi.
      throw new InternalServerErrorException({ statusCode: 500, code: "SCHEDULED_RESET_FAILED", message: err instanceof Error ? err.message : String(err) });
    }
  }
}

function assertCronAuth(auth?: string): void {
  const secrets = [process.env.RESET_CRON_SECRET, process.env.CRON_SECRET].filter((s): s is string => Boolean(s));
  if (!auth || !secrets.some((s) => safeEqual(auth, `Bearer ${s}`))) throw new UnauthorizedException();
}

@Controller("admin/weekly-resets")
@UseGuards(AdminGuard)
@RequirePermission("users")
export class AdminWeeklyResetController {
  constructor(
    private readonly reset: WeeklyResetService,
    private readonly archive: WeeklyArchiveService,
  ) {}

  @Get()
  list() {
    return this.archive.resets();
  }

  /** "Hozir yangilash" (yoki dryRun — faqat hisoblash). "YANGILASH" so'zisiz 400. */
  @Post("run")
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async run(@Body() body: ManualResetDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    const result = await this.reset.manual(admin.id, Boolean(body.dryRun));
    if (!result.dryRun) await this.archive.logManual(admin, ip, result);
    return result;
  }

  /**
   * Bir martalik TO'LIQ nollash — hamma foydalanuvchi (exempt ham), yakuniy imtihon
   * va sertifikatlar ham arxivlanadi. "HAMMASINI NOLLASH" iborasisiz 400.
   * dryRun — faqat sanaydi. Idempotent (FULL_RESET_KEY): ikkinchi chaqiruv skipped.
   * Xuddi shu amal CLI orqali: `npm run reset:all-now -- --dry-run | --confirm`.
   */
  @Post("full")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async full(@Body() body: FullResetDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    const result = await this.reset.fullReset({ dryRun: Boolean(body.dryRun), adminId: admin.id });
    if (!result.dryRun) await this.archive.logFull(admin, ip, result);
    return { ...result, previous: result.dryRun ? await this.reset.resetState(result.weekKey) : null };
  }

  /** Yangi jadval: faolmi, imtihon oynasi, keyingi va oxirgi "exam"/"daily" reset'lar. */
  @Get("schedule")
  schedule() {
    return this.reset.scheduleState();
  }

  /**
   * Yangi jadval profilini qo'lda bajarish: kind = exam | daily. dryRun — faqat sanaydi
   * (har qanday admin). Haqiqiy bajarish — faqat OWNER, tasdiq iborasi bilan
   * ("IMTIHONNI NOLLASH" / "KUNLIKNI NOLLASH") va faqat jadval faol bo'lganda.
   */
  @Post("scheduled")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async scheduledRun(@Body() body: ScheduledResetDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    const dryRun = Boolean(body.dryRun);
    if (body.confirm !== SCHEDULED_RESET_CONFIRM[body.kind]) {
      throw new BadRequestException({ statusCode: 400, code: "CONFIRM_MISMATCH", message: `Tasdiqlash uchun ${SCHEDULED_RESET_CONFIRM[body.kind]} iborasini yozing` });
    }
    if (!dryRun && admin.role !== "OWNER") {
      throw new ForbiddenException({ statusCode: 403, code: "OWNER_ONLY", message: "Qo'lda reset faqat sayt egasi (OWNER) uchun" });
    }
    const result = await this.reset.manualScheduled(body.kind, admin.id, dryRun);
    if (!result.dryRun) await this.archive.logManual(admin, ip, result);
    return result;
  }

  @Get(":weekKey/users")
  weekUsers(@Param() params: WeekParamDto, @Query() query: WeekUsersQueryDto) {
    return this.archive.weekUsers(params.weekKey, query);
  }
}

@Controller("admin/users/:id")
@UseGuards(AdminGuard)
@RequirePermission("users")
export class AdminUserArchiveController {
  constructor(
    private readonly archive: WeeklyArchiveService,
    private readonly reset: WeeklyResetService,
  ) {}

  /**
   * "Progressni to'liq nolga tushirish": shu foydalanuvchining test natijalari,
   * video va kalit so'zlar progressi arxivlanib nollanadi, yangi oqim yoqiladi.
   * "NOLLASH" so'zisiz 400. Yakuniy imtihon, sertifikat, to'lov va profilga tegilmaydi.
   */
  @Post("progress-reset")
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async progressReset(@Param() params: ArchiveUserParamDto, @Body() body: ProgressResetDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    await this.archive.assertUser(params.id);
    const result = await this.reset.resetUser(params.id, admin.id, Boolean(body.dryRun));
    if (!result.dryRun) await this.archive.logUserReset(admin, ip, params.id, result);
    return result;
  }

  @Get("results-archive")
  weeks(@Param() params: ArchiveUserParamDto) {
    return this.archive.userWeeks(params.id);
  }

  @Get("results-archive/:weekKey")
  week(@Param() params: ArchiveWeekParamDto) {
    return this.archive.userWeekDetail(params.id, params.weekKey);
  }

  /** Haftalik yangilanishdan ozod (masalan, "Umar" akkaunti). */
  @Post("weekly-reset-exempt")
  @HttpCode(200)
  exempt(@Param() params: ArchiveUserParamDto, @Body() body: ExemptDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.archive.setExempt(admin, ip, params.id, body.enabled);
  }
}

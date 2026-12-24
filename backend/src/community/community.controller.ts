import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from "class-validator";
import { AdminGuard, CurrentAdmin, RequestIp, RequirePermission } from "../admin/admin.guard";
import type { AdminUser } from "../admin/admin-request";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { SessionUser } from "../auth/auth.service";
import { EXAM_CATEGORIES } from "../common/exam-categories";
import { AVATAR_MAX_BYTES, AvatarService } from "./avatar.service";
import { EXAM_REPORT_STATUSES, ExamReportsService, type ExamReportStatus } from "./exam-reports.service";
import { LeaderboardService } from "./leaderboard.service";
import { ReferralService } from "./referral.service";

const LANGS = ["uz-latn", "uz-cyrl", "ru"] as const;

export class ExamReportCreateDto {
  @IsIn(LANGS)
  language: (typeof LANGS)[number];

  @IsIn(EXAM_CATEGORIES)
  category: (typeof EXAM_CATEGORIES)[number];

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  examDate: string;

  @IsString()
  @MaxLength(2000)
  text: string;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  options: string[];

  /** null — "To'g'ri javobni bilmayman". */
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(0)
  @Max(5)
  correctIndex: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class LeaderboardQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsIn([10, 100])
  top?: number;
}

export class LeaderboardVisibilityDto {
  @IsBoolean()
  hidden: boolean;
}

export class AdminExamReportQueryDto {
  @IsOptional()
  @IsIn(EXAM_REPORT_STATUSES)
  status?: ExamReportStatus;

  @IsOptional()
  @IsIn(EXAM_CATEGORIES)
  category?: string;

  @IsOptional()
  @IsIn(LANGS)
  language?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page?: number;
}

export class AdminExamReportUpdateDto {
  @IsIn(EXAM_REPORT_STATUSES)
  status: ExamReportStatus;

  @IsOptional()
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  adminNote?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  questionId?: string | null;
}

@Controller()
export class CommunityController {
  constructor(
    private readonly reports: ExamReportsService,
    private readonly referral: ReferralService,
    private readonly leaderboard: LeaderboardService,
    private readonly avatar: AvatarService,
  ) {}

  // --- Imtihonda tushgan savollar ---
  @Post("me/exam-reports")
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  createReport(@CurrentUser() user: SessionUser, @Body() body: ExamReportCreateDto) {
    return this.reports.create(user.id, { ...body, correctIndex: body.correctIndex ?? null });
  }

  @Get("me/exam-reports")
  @UseGuards(AuthGuard)
  myReports(@CurrentUser() user: SessionUser) {
    return this.reports.mine(user.id);
  }

  // --- Referal ---
  @Get("me/referral")
  @UseGuards(AuthGuard)
  myReferral(@CurrentUser() user: SessionUser) {
    return this.referral.mine(user.id);
  }

  // --- Bilimlar jangi ---
  /** Ommaviy, shaxsiy bo'lmagan ro'yxat — CDN 2 daqiqa keshlaydi. */
  @Get("leaderboard")
  @Header("Cache-Control", "public, max-age=60, s-maxage=120, stale-while-revalidate=600")
  top(@Query() q: LeaderboardQueryDto) {
    return this.leaderboard.top(q.top ?? 10);
  }

  @Get("me/leaderboard")
  @UseGuards(AuthGuard)
  myRank(@CurrentUser() user: SessionUser) {
    return this.leaderboard.me(user.id);
  }

  @Put("me/leaderboard-visibility")
  @UseGuards(AuthGuard)
  setVisibility(@CurrentUser() user: SessionUser, @Body() body: LeaderboardVisibilityDto) {
    return this.leaderboard.setHidden(user.id, body.hidden);
  }

  // --- Avatar ---
  @Post("me/avatar")
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: AVATAR_MAX_BYTES, files: 1 } }))
  uploadAvatar(@CurrentUser() user: SessionUser, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.avatar.upload(user.id, file);
  }

  @Delete("me/avatar")
  @UseGuards(AuthGuard)
  @HttpCode(200)
  removeAvatar(@CurrentUser() user: SessionUser) {
    return this.avatar.remove(user.id);
  }
}

@Controller("admin")
@UseGuards(AdminGuard)
export class AdminCommunityController {
  constructor(
    private readonly reports: ExamReportsService,
    private readonly avatar: AvatarService,
  ) {}

  @Get("exam-reports")
  @RequirePermission("content")
  list(@Query() q: AdminExamReportQueryDto) {
    return this.reports.adminList(q);
  }

  @Get("exam-reports/:id")
  @RequirePermission("content")
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.reports.adminGet(id);
  }

  @Patch("exam-reports/:id")
  @RequirePermission("content")
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: AdminExamReportUpdateDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.reports.adminUpdate(admin, ip, id, body);
  }

  @Delete("users/:id/avatar")
  @RequirePermission("users")
  @HttpCode(200)
  removeAvatar(@Param("id", ParseUUIDPipe) id: string, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.avatar.adminRemove(admin, ip, id);
  }
}

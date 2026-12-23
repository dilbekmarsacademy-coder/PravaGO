import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Type } from "class-transformer";
import { IsInt, IsString, IsUUID, Max, MaxLength, Min, MinLength } from "class-validator";
import { AdminGuard, CurrentAdmin, RequestIp, RequirePermission } from "../admin/admin.guard";
import type { AdminUser } from "../admin/admin-request";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { SessionUser } from "../auth/auth.service";
import { MockExamService } from "./mock-exam.service";
import { MOCK_EXAM_LIMITS } from "./mock-exam.settings";

export class MockAttemptParamDto {
  @IsUUID()
  id: string;
}

export class MockAnswerDto {
  @IsInt()
  @Min(0)
  @Max(1000)
  position: number;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  optionId: string;
}

export class MockExamSettingsDto {
  @Type(() => Number)
  @IsInt()
  @Min(MOCK_EXAM_LIMITS.questions.min)
  @Max(MOCK_EXAM_LIMITS.questions.max)
  questions: number;

  @Type(() => Number)
  @IsInt()
  @Min(MOCK_EXAM_LIMITS.minutes.min)
  @Max(MOCK_EXAM_LIMITS.minutes.max)
  minutes: number;

  @Type(() => Number)
  @IsInt()
  @Min(MOCK_EXAM_LIMITS.freeAttempts.min)
  @Max(MOCK_EXAM_LIMITS.freeAttempts.max)
  freeAttempts: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MOCK_EXAM_LIMITS.questions.max)
  passCorrect: number;
}

/** Kabinet: faqat o'z urinishlari (userId — sessiyadan; begona urinish — 404). */
@Controller("mock-exam")
@UseGuards(AuthGuard)
export class MockExamController {
  constructor(private readonly service: MockExamService) {}

  @Get()
  overview(@CurrentUser() user: SessionUser) {
    return this.service.overview(user.id);
  }

  @Get("results")
  results(@CurrentUser() user: SessionUser) {
    return this.service.results(user.id);
  }

  @Get("mistakes")
  mistakes(@CurrentUser() user: SessionUser) {
    return this.service.mistakes(user.id);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  start(@CurrentUser() user: SessionUser) {
    return this.service.start(user.id);
  }

  @Get(":id")
  get(@Param() params: MockAttemptParamDto, @CurrentUser() user: SessionUser) {
    return this.service.get(user.id, params.id);
  }

  @Get(":id/questions")
  questions(@Param() params: MockAttemptParamDto, @CurrentUser() user: SessionUser) {
    return this.service.questions(user.id, params.id);
  }

  @Post(":id/answers")
  @HttpCode(200)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  answer(@Param() params: MockAttemptParamDto, @Body() body: MockAnswerDto, @CurrentUser() user: SessionUser) {
    return this.service.answer(user.id, params.id, body.position, body.optionId);
  }

  @Post(":id/finish")
  @HttpCode(200)
  finish(@Param() params: MockAttemptParamDto, @CurrentUser() user: SessionUser) {
    return this.service.finish(user.id, params.id);
  }

  @Get(":id/review")
  review(@Param() params: MockAttemptParamDto, @CurrentUser() user: SessionUser) {
    return this.service.review(user.id, params.id);
  }
}

/** Admin: imtihon sozlamalari (savollar soni, vaqt, bepul urinishlar, o'tish chegarasi). */
@Controller("admin/mock-exam")
@UseGuards(AdminGuard)
@RequirePermission("content")
export class AdminMockExamController {
  constructor(private readonly service: MockExamService) {}

  @Get("settings")
  settings() {
    return this.service.getSettings();
  }

  @Put("settings")
  update(@Body() body: MockExamSettingsDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.service.setSettings(admin, ip, body);
  }
}

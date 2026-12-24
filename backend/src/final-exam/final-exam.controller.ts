import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { AdminGuard, CurrentAdmin, RequestIp, RequirePermission } from "../admin/admin.guard";
import type { AdminUser } from "../admin/admin-request";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { SessionUser } from "../auth/auth.service";
import {
  AdminFinalAttemptParamDto,
  AdminFinalGrantDto,
  AdminFinalRefreshDto,
  AdminFinalExamQueryDto,
  AdminFinalResetDto,
  AdminFinalUserParamDto,
  CertificateNameDto,
  CertificateParamDto,
  FinalAnswerDto,
  FinalAttemptParamDto,
  FinalSkipDto,
  StartFinalExamDto,
} from "./final-exam.dto";
import { FinalExamService } from "./final-exam.service";

/** Kabinet: yakuniy imtihon (faqat o'z urinishlari, userId — sessiyadan). */
@Controller("final-exam")
@UseGuards(AuthGuard)
export class FinalExamController {
  constructor(private readonly service: FinalExamService) {}

  @Get()
  overview(@CurrentUser() user: SessionUser) {
    return this.service.overview(user.id);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  start(@Body() body: StartFinalExamDto, @CurrentUser() user: SessionUser) {
    return this.service.start(user.id, body.type);
  }

  @Get("attempts/:id")
  get(@Param() params: FinalAttemptParamDto, @CurrentUser() user: SessionUser) {
    return this.service.get(user.id, params.id);
  }

  @Get("attempts/:id/questions")
  questions(@Param() params: FinalAttemptParamDto, @CurrentUser() user: SessionUser) {
    return this.service.questions(user.id, params.id);
  }

  /** Javob — daqiqada 60 tagacha (bir savolga bir marta). */
  @Post("attempts/:id/answers")
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  answer(@Param() params: FinalAttemptParamDto, @Body() body: FinalAnswerDto, @CurrentUser() user: SessionUser) {
    return this.service.answer(user.id, params.id, body.position, body.optionId);
  }

  /** Javobsiz tashlab ketilgan savol — variantlar qayta aralashtiriladi. */
  @Post("attempts/:id/skip")
  @HttpCode(200)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  skip(@Param() params: FinalAttemptParamDto, @Body() body: FinalSkipDto, @CurrentUser() user: SessionUser) {
    return this.service.skip(user.id, params.id, body.position);
  }

  @Post("attempts/:id/finish")
  @HttpCode(200)
  finish(@Param() params: FinalAttemptParamDto, @CurrentUser() user: SessionUser) {
    return this.service.finish(user.id, params.id);
  }
}

/** Kabinet: "Sertifikatlar" bo'limi. */
@Controller("certificates")
@UseGuards(AuthGuard)
export class CertificatesController {
  constructor(private readonly service: FinalExamService) {}

  @Get()
  list(@CurrentUser() user: SessionUser) {
    return this.service.certificates(user.id);
  }

  @Get(":number")
  get(@Param() params: CertificateParamDto, @CurrentUser() user: SessionUser) {
    return this.service.certificate(user.id, params.number);
  }

  @Post(":number/name")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  setName(@Param() params: CertificateParamDto, @Body() body: CertificateNameDto, @CurrentUser() user: SessionUser) {
    return this.service.setCertificateName(user.id, params.number, body.fullName);
  }

  @Post(":number/celebrated")
  @HttpCode(200)
  celebrated(@Param() params: CertificateParamDto, @CurrentUser() user: SessionUser) {
    return this.service.markCelebrated(user.id, params.number);
  }
}

/** Ommaviy tekshirish (/sertifikat/<raqam>) — faqat ism, natija va sana. */
@Controller("public/certificates")
export class PublicCertificatesController {
  constructor(private readonly service: FinalExamService) {}

  @Get(":number")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  verify(@Param() params: CertificateParamDto) {
    return this.service.verify(params.number);
  }
}

/** Admin panel: yakuniy imtihon natijalari va urinishlarni nolga qaytarish. */
@Controller("admin/final-exam")
@UseGuards(AdminGuard)
@RequirePermission("users")
export class AdminFinalExamController {
  constructor(private readonly service: FinalExamService) {}

  @Get()
  list(@Query() query: AdminFinalExamQueryDto) {
    return this.service.adminList(query);
  }

  /** Hozir shaxsan ochilganlar. */
  @Get("access")
  grants() {
    return this.service.adminGrants();
  }

  @Get("users/:userId/access")
  access(@Param() params: AdminFinalUserParamDto) {
    return this.service.adminAccessState(params.userId);
  }

  /** Imtihonni shaxsan ochish (haftalik oynadan tashqari ham). */
  @Post("users/:userId/access")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  grant(@Param() params: AdminFinalUserParamDto, @Body() body: AdminFinalGrantDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.service.adminGrant(admin, ip, params.userId, body);
  }

  @Post("users/:userId/access/revoke")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  revoke(@Param() params: AdminFinalUserParamDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.service.adminRevoke(admin, ip, params.userId);
  }

  /** Urinishlarni yangilash: eski urinishlar saqlanadi, yangi hisobga kirmaydi. */
  @Post("users/:userId/refresh")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  refresh(@Param() params: AdminFinalUserParamDto, @Body() body: AdminFinalRefreshDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.service.adminRefresh(admin, ip, params.userId, body);
  }

  @Get("users/:userId")
  user(@Param() params: AdminFinalUserParamDto) {
    return this.service.adminUser(params.userId);
  }

  @Get("attempts/:attemptId")
  attempt(@Param() params: AdminFinalAttemptParamDto) {
    return this.service.adminAttempt(params.attemptId);
  }

  @Post("users/:userId/reset")
  @HttpCode(200)
  reset(@Param() params: AdminFinalUserParamDto, @Body() body: AdminFinalResetDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.service.adminReset(admin, ip, params.userId, body.type);
  }

  /** Ikkala tur: urinishlar, o'rtacha va sertifikat — nolga. */
  @Post("users/:userId/restart")
  @HttpCode(200)
  restart(@Param() params: AdminFinalUserParamDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.service.adminRestart(admin, ip, params.userId);
  }
}

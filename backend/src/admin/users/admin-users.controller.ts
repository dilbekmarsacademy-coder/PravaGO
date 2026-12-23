import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Query, UseGuards } from "@nestjs/common";
import { AdminGuard, CurrentAdmin, RequestIp, RequirePermission } from "../admin.guard";
import type { AdminUser } from "../admin-request";
import { AuditService } from "../audit.service";
import { PaymentsService } from "../../payments/payments.service";
import { CreatePaymentDto, MentorAssignDto, PaymentActionDto, PaymentsQueryDto, SiteAccessDto, UnlockAllDto, UserIdParamDto, UsersQueryDto } from "./admin-users.dto";
import { AdminUsersService } from "./admin-users.service";

@Controller("admin/users")
@UseGuards(AdminGuard)
@RequirePermission("users")
export class AdminUsersController {
  constructor(
    private readonly users: AdminUsersService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list(@Query() query: UsersQueryDto) {
    return this.users.list(query);
  }

  /** CSV (Excel uchun `;` ajratgich, UTF-8 BOM). Eksport ham audit'ga yoziladi — shaxsiy ma'lumot chiqadi. */
  @Get("export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="foydalanuvchilar.csv"')
  async export(@Query() query: UsersQueryDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string): Promise<string> {
    const csv = await this.users.csv({ ...query, page: 1, pageSize: 200 });
    await this.audit.log(admin, ip, { action: "users.exported", entityType: "user", after: { filters: { q: query.q, payment: query.payment, activity: query.activity } } });
    return csv;
  }

  /**
   * Saytni yopish / ochish — bitta yoki bir nechta foydalanuvchi (ikkala tur:
   * markaz o'quvchilari va o'zi ro'yxatdan o'tganlar).
   */
  @Post("site-access")
  @HttpCode(200)
  siteAccess(@Body() body: SiteAccessDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.users.setSiteAccess(admin, ip, body.ids, body.blocked, body.reason);
  }

  @Get(":id")
  detail(@Param() params: UserIdParamDto) {
    return this.users.detail(params.id);
  }

  /** Shu o'quvchiga hamma narsani ochish/yopish (video va kalit so'z shartisiz test, barcha kunlar). */
  @Post(":id/unlock-all")
  @HttpCode(200)
  unlockAll(@Param() params: UserIdParamDto, @Body() body: UnlockAllDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.users.setUnlockAll(admin, ip, params.id, body.enabled);
  }

  /** Shu o'quvchiga barcha kunlardagi videodarslarni ochish/yopish (test sharti o'zgarmaydi). */
  @Post(":id/videos-unlocked")
  @HttpCode(200)
  videosUnlocked(@Param() params: UserIdParamDto, @Body() body: UnlockAllDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.users.setVideosUnlocked(admin, ip, params.id, body.enabled);
  }

  /** Foydalanuvchini butunlay o'chirish: sessiyalari, progressi va saqlanganlari bilan. Onlayn buyurtmalar (Payme/Click) saqlanadi — Order.userId NULL bo'ladi. */
  /** Oddiy foydalanuvchiga vaqtinchalik parol — javobda bir marta (keshlanmaydi). */
  @Post(":id/temp-password")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  tempPassword(@Param() params: UserIdParamDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.users.setTemporaryPassword(admin, ip, params.id);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@Param() params: UserIdParamDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string): Promise<void> {
    await this.users.remove(admin, ip, params.id);
  }
}

@Controller("admin/payments")
@UseGuards(AdminGuard)
@RequirePermission("payments")
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  list(@Query() query: PaymentsQueryDto) {
    return this.payments.list(query);
  }

  @Get("mentor")
  mentor() {
    return this.payments.mentorList();
  }

  /** Jonli dars tayinlandi / belgini qaytarish (faqat belgi va izoh). */
  @Post("mentor/:id")
  @HttpCode(200)
  mentorAssign(@Param() params: UserIdParamDto, @Body() body: MentorAssignDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.payments.setMentorAssigned(admin, ip, params.id, body.assigned, body.note);
  }

  /** Qo'lda to'lov qo'shish (masalan naqd yoki o'tkazma bilan to'langan). */
  @Post()
  create(@Body() body: CreatePaymentDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.payments.create(admin, ip, body);
  }

  @Post(":id/confirm")
  @HttpCode(200)
  confirm(@Param() params: UserIdParamDto, @Body() body: PaymentActionDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.payments.setStatus(admin, ip, params.id, "CONFIRMED", body.note);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  cancel(@Param() params: UserIdParamDto, @Body() body: PaymentActionDto, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.payments.setStatus(admin, ip, params.id, "CANCELLED", body.note);
  }
}

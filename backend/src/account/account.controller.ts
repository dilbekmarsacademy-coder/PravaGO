import { Body, Controller, Get, Header, HttpCode, Post, Put, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { Throttle } from "@nestjs/throttler";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestIp } from "../common/request-ip";
import type { SessionUser } from "../auth/auth.service";
import { PaymentsService, type MyPaymentDto } from "../payments/payments.service";
import { LanguageDto, PaymentRequestDto, RegisterDto } from "./account.dto";
import { AccountService, type MeDto } from "./account.service";
import { KabinetService, type KabinetProfileDto, type KabinetSummaryDto, type PaymentHistoryItemDto } from "./kabinet.service";

@Controller()
@UseGuards(AuthGuard)
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly payments: PaymentsService,
    private readonly kabinet: KabinetService,
  ) {}

  /** Kabinet bosh ekrani: sevimli, xato va saytdagi jami savollar soni. */
  @Get("me/summary")
  summary(@CurrentUser() user: SessionUser): Promise<KabinetSummaryDto> {
    return this.kabinet.summary(user.id);
  }

  /** Profil (faqat o'qish): o'z telefoni shu yerda qaytadi. */
  @Get("me/profile")
  @Header("Cache-Control", "no-store")
  profile(@CurrentUser() user: SessionUser): Promise<KabinetProfileDto> {
    return this.kabinet.profile(user.id);
  }

  /** To'lov tarixi — faqat o'ziniki. */
  @Get("me/payment-history")
  @Header("Cache-Control", "no-store")
  paymentHistory(@CurrentUser() user: SessionUser): Promise<PaymentHistoryItemDto[]> {
    return this.kabinet.paymentHistory(user.id);
  }

  @Get("me")
  me(@CurrentUser() user: SessionUser): Promise<MeDto> {
    return this.account.me(user.id);
  }

  @Post("me/register")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  register(@CurrentUser() user: SessionUser, @Body() body: RegisterDto, @Req() req: Request): Promise<MeDto> {
    return this.account.register(user.id, body, requestIp(req));
  }

  @Put("me/language")
  @HttpCode(204)
  async language(@CurrentUser() user: SessionUser, @Body() body: LanguageDto): Promise<void> {
    await this.account.setLanguage(user.id, body.preferredLanguage);
  }

  /** /tolov: "kutilmoqda" to'lov so'rovi — admin panelda tasdiqlanadi. */
  @Post("payments/request")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  request(@CurrentUser() user: SessionUser, @Body() body: PaymentRequestDto): Promise<MyPaymentDto> {
    return this.payments.request(user.id, body.note?.trim() || undefined);
  }

  @Get("payments/mine")
  mine(@CurrentUser() user: SessionUser): Promise<MyPaymentDto[]> {
    return this.payments.mine(user.id);
  }
}

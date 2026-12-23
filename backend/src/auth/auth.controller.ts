import { Body, Controller, ForbiddenException, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { requestIp } from "../common/request-ip";
import { AuthGuard, CurrentUser } from "./auth.guard";
import { AuthService, type SessionUser } from "./auth.service";
import { CenterLoginDto, TransferExchangeDto } from "./center-auth.dto";
import { CenterAuthService } from "./center-auth.service";
import { PasswordChangeDto, PasswordLoginDto, PasswordRegisterDto } from "./password-auth.dto";
import { PasswordAuthService } from "./password-auth.service";
import type { RequestWithUser } from "./session.middleware";
import { SessionsService } from "./sessions.service";
import { TransferService, transferSourceOrigins, transferTargetOrigins } from "./transfer.service";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly center: CenterAuthService,
    private readonly transfer: TransferService,
    private readonly password: PasswordAuthService,
    private readonly sessions: SessionsService,
  ) {}

  /**
   * v2: telefon + parol bilan ro'yxatdan o'tish. Anonim sessiya bilan kelsa —
   * o'sha foydalanuvchining progressi saqlanadi. Band raqam — 409 PHONE_TAKEN.
   * Cheklov bazada (telefon + IP, PasswordAuthService) — Vercel'da xotiradagi
   * throttle har instansiyada alohida, shuning uchun bu yerda faqat umumiy standart chegara.
   */
  @Post("register")
  @HttpCode(201)
  register(@Body() body: PasswordRegisterDto, @Req() req: RequestWithUser, @Headers("user-agent") userAgent?: string) {
    return this.password.register(body, req.user, requestIp(req), userAgent);
  }

  /** v2: telefon + parol bilan kirish (oddiy foydalanuvchi va markaz o'quvchisi). Cheklov bazada. */
  @Post("login")
  @HttpCode(200)
  login(@Body() body: PasswordLoginDto, @Req() req: Request, @Headers("user-agent") userAgent?: string) {
    return this.password.login(body, requestIp(req), userAgent);
  }

  /** Profil → "Faol seanslar". */
  @Get("sessions")
  @UseGuards(AuthGuard)
  listSessions(@CurrentUser() user: SessionUser) {
    return this.sessions.list(user);
  }

  /** O'z seansini yopish (shu yoki boshqa qurilma). */
  /** O'z parolini eski parol bilan almashtirish; boshqa seanslar yopiladi. */
  @Post("password")
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  changePassword(@CurrentUser() user: SessionUser, @Body() body: PasswordChangeDto, @Req() req: Request, @Headers("user-agent") userAgent?: string) {
    return this.password.changePassword(user, body, requestIp(req), userAgent);
  }

  @Post("sessions/:id/revoke")
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async revokeSession(@CurrentUser() user: SessionUser, @Param("id", new ParseUUIDPipe()) id: string): Promise<void> {
    await this.sessions.revoke(user, id);
  }

  // Yangi anonim sessiya. Bitta IP daqiqasiga 10 ta — foydalanuvchi
  // jadvalini sun'iy to'ldirishning oldini olish uchun.
  @Post("session")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createSession(@Headers("user-agent") userAgent?: string): Promise<{ token: string; expiresAt: Date }> {
    return this.auth.createAnonymousSession(userAgent);
  }

  /** "Men shu yerda o'qiyman": markaz o'quvchisi telefon + login + parol bilan kiradi. */
  @Post("center/login")
  @HttpCode(200)
  // Markaz sinfi bitta IP'dan kiradi — dars boshida ko'p kirish bo'ladi; asosiy himoya — xato urinishlar hisobi.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  centerLogin(@Body() body: CenterLoginDto, @Req() req: Request, @Headers("user-agent") userAgent?: string) {
    return this.center.login(body, requestIp(req), userAgent);
  }

  /**
   * Yengil "sessiya hali amalda" tekshiruvi (markaz o'quvchisi sahifasi har
   * ~45 s chaqiradi). Tekshiruvning o'zi SessionMiddleware'da — bu yerda
   * faqat 204; bekor qilingan sessiya 401 + kod oladi.
   */
  @Get("check")
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  check(): void {}

  /**
   * Domen ko'chishi, 1-qadam (eski manzil): joriy sessiya uchun 60 soniyalik
   * bir martalik kod. Faqat eski domendan (Origin) va yaroqli sessiya bilan.
   * Admin panel sessiyasi bilan chaqirilsa — 403 (admin yangi manzilda o'zi kiradi).
   */
  @Post("transfer-code")
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  transferCode(@CurrentUser() user: SessionUser, @Req() req: Request, @Headers("origin") origin?: string) {
    this.transfer.assertOrigin(origin, transferSourceOrigins());
    if (req.headers["x-admin-session"] || req.headers["x-admin-proxy-key"]) {
      throw new ForbiddenException({ statusCode: 403, code: "ADMIN_NOT_TRANSFERABLE", message: "Admin yangi manzilda qaytadan kiradi" });
    }
    return this.transfer.createCode(user);
  }

  /** 2-qadam (yangi manzil): kod → yangi sessiya; kod bir marta ishlaydi, yaroqsiz/eskirgan — 401. */
  @Post("transfer-exchange")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  transferExchange(@Body() body: TransferExchangeDto, @Headers("origin") origin?: string, @Headers("user-agent") userAgent?: string) {
    this.transfer.assertOrigin(origin, transferTargetOrigins());
    return this.transfer.exchange(body.code, userAgent);
  }

  @Post("logout")
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async logout(@CurrentUser() user: SessionUser): Promise<void> {
    await this.auth.logout(user);
  }
}

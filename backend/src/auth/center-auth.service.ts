import { ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { getDummyHash, verifySecret } from "../admin/password";
import { normalizePhone } from "../common/phone";
import { SITE_CLOSED_ERROR } from "./auth.service";
import { normalizeLogin } from "./center-credentials";
import { IP_LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS, loginFailures, rateLimited } from "./login-limits";
import { issuePasswordSession } from "./session-issue";

/** Login bo'yicha: 15 daqiqada 5 ta xato urinishdan keyin blok. */
export const CENTER_LOGIN_MAX_FAILURES = 5;
/**
 * IP bo'yicha chegara kattaroq: markazdagi o'quvchilar odatda bitta umumiy
 * IP'dan (Wi-Fi) kiradi — bir kishining xatolari butun sinfni bloklamasin.
 */
export const CENTER_LOGIN_MAX_IP_FAILURES = IP_LOGIN_MAX_FAILURES;
export const CENTER_LOGIN_WINDOW_MS = LOGIN_WINDOW_MS;

const INVALID = "Telefon, login yoki parol noto'g'ri";

@Injectable()
export class CenterAuthService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Telefon + login + parol — uchalasi bitta markaz akkauntiga mos kelishi shart.
   * Qaysi biri xato ekani aytilmaydi; login topilmasa ham parol xeshi
   * tekshiriladi (vaqt bo'yicha farq qilmasligi uchun).
   *
   * Yagona faol qurilma: yangi sessiya yaratiladi va User.activeSessionId
   * bitta UPDATE bilan uning ustiga yoziladi — oxirgi yozilgan g'olib, oldingi
   * barcha sessiyalar keyingi so'rovda 401 SESSION_REPLACED oladi.
   */
  async login(
    input: { phone: string; login: string; password: string },
    ip: string,
    userAgent: string | undefined,
  ): Promise<{ token: string; expiresAt: Date }> {
    const login = normalizeLogin(input.login).slice(0, 100);
    const phone = normalizePhone(input.phone);
    const ua = userAgent?.slice(0, 300) || null;

    // Xato urinishlar: faqat "bad_credentials"/"inactive" ("site_closed" — parol to'g'ri edi;
    // ro'yxatdan o'tish urinishlari ham hisobga kirmaydi). IP hisobi telefon+parol kirishi bilan umumiy.
    const failures = await loginFailures(this.prisma, login, ip);
    if (failures.ip >= CENTER_LOGIN_MAX_IP_FAILURES || failures.key >= CENTER_LOGIN_MAX_FAILURES) {
      await this.prisma.userLoginAttempt.create({ data: { login, ip, success: false, reason: "rate_limited", userAgent: ua } });
      throw rateLimited("LOGIN_RATE_LIMITED");
    }

    const user = login
      ? await this.prisma.user.findUnique({
          where: { login },
          select: { id: true, type: true, phone: true, passwordHash: true, isActive: true, siteAccessBlocked: true },
        })
      : null;
    const passwordOk = await verifySecret(user?.passwordHash ?? (await getDummyHash()), input.password);
    const matches = Boolean(user && user.type === "CENTER" && passwordOk && phone && user.phone === phone);

    if (!user || !matches) {
      await this.prisma.userLoginAttempt.create({ data: { login, ip, success: false, reason: "bad_credentials", userAgent: ua } });
      throw new UnauthorizedException({ statusCode: 401, code: "INVALID_CREDENTIALS", message: INVALID });
    }
    if (!user.isActive) {
      await this.prisma.userLoginAttempt.create({ data: { login, ip, success: false, reason: "inactive", userAgent: ua } });
      throw new ForbiddenException({ statusCode: 403, code: "ACCOUNT_INACTIVE", message: "Akkaunt faol emas, markazga murojaat qiling" });
    }
    // Parol to'g'ri bo'lsa ham — sayt yopilgan foydalanuvchiga sessiya berilmaydi.
    if (user.siteAccessBlocked) {
      await this.prisma.userLoginAttempt.create({ data: { login, ip, success: false, reason: "site_closed", userAgent: ua } });
      throw new ForbiddenException(SITE_CLOSED_ERROR);
    }

    return issuePasswordSession(this.prisma, { id: user.id, type: "CENTER" }, ua, (tx) =>
      tx.userLoginAttempt.create({ data: { login, ip, success: true, reason: "ok", userAgent: ua } }),
    );
  }
}

import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { getDummyHash, hashSecret, verifySecret } from "../admin/password";
import { passwordProblems } from "../common/password-policy";
import { normalizePhone } from "../common/phone";
import { OFFER_VERSION } from "../common/registration";
import { PrismaService } from "../prisma/prisma.service";
import { linkReferralOnRegister } from "../community/referral.service";
import { SITE_CLOSED_ERROR, type SessionUser } from "./auth.service";
import {
  IP_LOGIN_MAX_FAILURES,
  PHONE_LOGIN_MAX_FAILURES,
  PHONE_REGISTER_MAX_ATTEMPTS,
  passwordChangeKey,
  loginFailures,
  phoneKey,
  rateLimited,
  registerAttempts,
  registerIpLimitPerHour,
  registerKey,
} from "./login-limits";
import type { PasswordChangeDto, PasswordLoginDto, PasswordRegisterDto } from "./password-auth.dto";
import { issuePasswordSession, type IssuedSession } from "./session-issue";

/** Noto'g'ri telefon va noto'g'ri parol — bir xil xabar (raqam borligi bilinmasin). */
const INVALID_CREDENTIALS = { statusCode: 401, code: "INVALID_CREDENTIALS", message: "Telefon yoki parol noto'g'ri" } as const;

/**
 * Band raqam: saytdagi ro'yxatdan o'tish mavjud akkauntga HECH QACHON parol
 * qo'ymaydi (akkauntni birov egallab olmasligi uchun). Parolsiz akkaunt egasi
 * parolni Telegram bot yoki admin orqali oladi.
 */
const PHONE_TAKEN = {
  statusCode: 409,
  code: "PHONE_TAKEN",
  message: "Bu raqam bilan akkaunt bor. Akkauntga kiring yoki parolni tiklang.",
} as const;

/**
 * Telefon + parol bilan ro'yxatdan o'tish va kirish (v2). Eski yo'llar
 * (anonim sessiya, "Men shu yerda o'qiyman", POST /me/register) o'zgarmagan.
 * Parol va token hech qayerga yozilmaydi: bazada faqat argon2id xeshi va token sha256 xeshi.
 */
@Injectable()
export class PasswordAuthService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Ro'yxatdan o'tish. So'rov anonim qurilma sessiyasi bilan kelsa (hali
   * ro'yxatdan o'tmagan, telefoni va paroli yo'q foydalanuvchi) — akkaunt
   * shu foydalanuvchining o'zida yaratiladi: video, test, saqlanganlar saqlanadi.
   * Aks holda yangi foydalanuvchi. Har ikki holda yangi token beriladi (eski anonim token bekor).
   */
  async register(input: PasswordRegisterDto, current: SessionUser | undefined, ip: string, userAgent: string | undefined): Promise<IssuedSession> {
    const phone = normalizePhone(input.phone);
    if (!phone) throw new BadRequestException({ statusCode: 400, code: "PHONE_INVALID", message: "Telefon raqam +998 XX XXX XX XX ko'rinishida bo'lsin" });
    if (input.password !== input.passwordConfirm) {
      throw new BadRequestException({ statusCode: 400, code: "PASSWORD_MISMATCH", message: "Parol va tasdig'i bir xil emas" });
    }
    const problems = passwordProblems(input.password);
    if (problems.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: "PASSWORD_WEAK",
        problems,
        message: "Parol kamida 8 belgi bo'lsin va katta harf, kichik harf hamda raqamdan iborat bo'lsin",
      });
    }

    const ua = userAgent?.slice(0, 300) || null;
    const key = registerKey(phone);
    // IP: soatiga N ta urinish (muvaffaqiyatlilari ham shu hisobda — eski IP-soat limiti bilan bir xil son).
    const attempts = await registerAttempts(this.prisma, key, ip);
    if (attempts.key >= PHONE_REGISTER_MAX_ATTEMPTS || attempts.ip >= registerIpLimitPerHour()) {
      await this.prisma.userLoginAttempt.create({ data: { login: key, ip, success: false, reason: "rate_limited", userAgent: ua } });
      throw rateLimited("REGISTER_RATE_LIMITED");
    }

    const owner = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (owner) {
      await this.prisma.userLoginAttempt.create({ data: { login: key, ip, success: false, reason: "phone_taken", userAgent: ua } });
      throw new ConflictException(PHONE_TAKEN);
    }

    // Anonim sessiyadagi faollik saqlanishi uchun — shu foydalanuvchining o'zi (faqat toza anonim akkaunt).
    const anon = current
      ? await this.prisma.user.findFirst({
          where: { id: current.id, type: "SELF", registeredAt: null, phone: null, passwordHash: null, isActive: true, siteAccessBlocked: false },
          select: { id: true, preferredLanguage: true },
        })
      : null;

    const passwordHash = await hashSecret(input.password);
    const now = new Date();
    const profile = {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      phone,
      passwordHash,
      examStatus: input.examStatus,
      preferredLanguage: input.preferredLanguage ?? anon?.preferredLanguage ?? null,
      registeredAt: now,
      registrationIp: ip,
      // Yangi ro'yxatdan o'tgan foydalanuvchi — yangi oqim (video → kalit so'zlar → test).
      topicFlowGatingEnabled: true,
      consentAt: now,
      offerVersion: OFFER_VERSION,
      // Oynada "ism va familiya bosh harfi reytingda ko'rinadi" izohi bor; profilda o'chiriladi.
      leaderboardHidden: false,
      lastActiveAt: now,
    };

    try {
      const userId = anon
        ? (await this.prisma.user.update({ where: { id: anon.id }, data: profile, select: { id: true } })).id
        : (await this.prisma.user.create({ data: profile, select: { id: true } })).id;
      await linkReferralOnRegister(this.prisma, userId, input.ref);
      return await issuePasswordSession(this.prisma, { id: userId, type: "SELF" }, ua, async (tx) => {
        // Eski anonim token endi ishlamaydi (sessiya almashtiriladi).
        if (anon && current) await tx.session.deleteMany({ where: { id: current.sessionId, userId } });
        await tx.userLoginAttempt.create({ data: { login: key, ip, success: true, reason: "registered", userAgent: ua } });
      });
    } catch (err) {
      // Bir vaqtdagi ikki ro'yxatdan o'tish: raqam UNIQUE.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new ConflictException(PHONE_TAKEN);
      throw err;
    }
  }

  /**
   * Telefon + parol bilan kirish. Markaz o'quvchisi ham shu yerdan (login
   * maydonisiz) kiradi — yagona faol qurilma qoidasi va bloklash saqlanadi.
   * Paroli yo'q akkaunt, noto'g'ri raqam va noto'g'ri parol — bir xil 401.
   */
  async login(input: PasswordLoginDto, ip: string, userAgent: string | undefined): Promise<IssuedSession> {
    const phone = normalizePhone(input.phone);
    const key = phoneKey(phone, input.phone);
    const ua = userAgent?.slice(0, 300) || null;

    const failures = await loginFailures(this.prisma, key, ip);
    if (failures.key >= PHONE_LOGIN_MAX_FAILURES || failures.ip >= IP_LOGIN_MAX_FAILURES) {
      await this.prisma.userLoginAttempt.create({ data: { login: key, ip, success: false, reason: "rate_limited", userAgent: ua } });
      throw rateLimited("LOGIN_RATE_LIMITED");
    }

    const user = phone
      ? await this.prisma.user.findUnique({
          where: { phone },
          select: { id: true, type: true, passwordHash: true, isActive: true, siteAccessBlocked: true },
        })
      : null;
    // Akkaunt topilmasa ham xesh tekshiriladi — javob vaqti bo'yicha farq qilmasin.
    const passwordOk = await verifySecret(user?.passwordHash ?? (await getDummyHash()), input.password);
    if (!user || !user.passwordHash || !passwordOk) {
      await this.prisma.userLoginAttempt.create({ data: { login: key, ip, success: false, reason: "bad_credentials", userAgent: ua } });
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (!user.isActive) {
      await this.prisma.userLoginAttempt.create({ data: { login: key, ip, success: false, reason: "inactive", userAgent: ua } });
      throw new ForbiddenException({ statusCode: 403, code: "ACCOUNT_INACTIVE", message: "Akkaunt faol emas, administratorga murojaat qiling" });
    }
    // Parol to'g'ri bo'lsa ham — sayt yopilgan foydalanuvchiga sessiya berilmaydi.
    if (user.siteAccessBlocked) {
      await this.prisma.userLoginAttempt.create({ data: { login: key, ip, success: false, reason: "site_closed", userAgent: ua } });
      throw new ForbiddenException(SITE_CLOSED_ERROR);
    }
    return issuePasswordSession(this.prisma, { id: user.id, type: user.type }, ua, (tx) =>
      tx.userLoginAttempt.create({ data: { login: key, ip, success: true, reason: "ok", userAgent: ua } }),
    );
  }

  /**
   * O'z parolini almashtirish (kabinet → Profil). Eski parol tekshiriladi; xato urinishlar
   * bazada hisoblanadi (5 ta / 15 daqiqa). Muvaffaqiyatda joriy seansdan boshqa barcha
   * seanslar yopiladi. Parolsiz eski akkaunt — 400 NO_PASSWORD (admin vaqtinchalik parol beradi).
   */
  async changePassword(user: SessionUser, input: PasswordChangeDto, ip: string, userAgent: string | undefined): Promise<{ sessionsRevoked: number }> {
    const key = passwordChangeKey(user.id);
    const ua = userAgent?.slice(0, 300) || null;
    const failures = await loginFailures(this.prisma, key, ip);
    if (failures.key >= PHONE_LOGIN_MAX_FAILURES || failures.ip >= IP_LOGIN_MAX_FAILURES) throw rateLimited("LOGIN_RATE_LIMITED");

    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true, passwordMustChange: true } });
    if (!row.passwordHash) throw new BadRequestException({ statusCode: 400, code: "NO_PASSWORD", message: "Akkauntda parol yo'q — admin bilan bog'laning" });
    // Majburiy almashtirish: foydalanuvchi hozirgina vaqtinchalik parol bilan kirgan — joriy parol so'ralmaydi.
    if (!row.passwordMustChange && !(await verifySecret(row.passwordHash, input.currentPassword ?? ""))) {
      await this.prisma.userLoginAttempt.create({ data: { login: key, ip, success: false, reason: "bad_credentials", userAgent: ua } });
      // 401 emas: klient 401 ni "seans tugagan" deb tushunib, foydalanuvchini anonim seansga o'tkazib yuboradi.
      throw new BadRequestException({ statusCode: 400, code: "CURRENT_PASSWORD_INVALID", message: "Joriy parol noto'g'ri" });
    }
    if (input.newPassword !== input.newPasswordConfirm) {
      throw new BadRequestException({ statusCode: 400, code: "PASSWORD_MISMATCH", message: "Parol va tasdig'i bir xil emas" });
    }
    const problems = passwordProblems(input.newPassword);
    if (problems.length) throw new BadRequestException({ statusCode: 400, code: "PASSWORD_WEAK", message: "Parol talablarga mos emas", problems });
    if (await verifySecret(row.passwordHash, input.newPassword)) {
      throw new BadRequestException({ statusCode: 400, code: "PASSWORD_SAME", message: "Yangi parol eskisidan farq qilishi kerak" });
    }
    const passwordHash = await hashSecret(input.newPassword);
    const removed = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordMustChange: false } });
      const r = await tx.session.deleteMany({ where: { userId: user.id, id: { not: user.sessionId } } });
      await tx.userLoginAttempt.create({ data: { login: key, ip, success: true, reason: "ok", userAgent: ua } });
      return r.count;
    });
    return { sessionsRevoked: removed };
  }
}

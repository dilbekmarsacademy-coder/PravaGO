import { ForbiddenException, Injectable, NestMiddleware, UnauthorizedException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { AuthService, SITE_CLOSED_ERROR, type SessionRejection, type SessionUser } from "./auth.service";

export type RequestWithUser = Request & { user?: SessionUser };

const REJECTION_MESSAGES: Record<Exclude<SessionRejection, "SITE_CLOSED">, string> = {
  SESSION_REPLACED: "Bu akkauntga boshqa qurilmadan kirildi",
  SESSION_REVOKED: "Sessiya bekor qilingan — qaytadan kiring",
  ACCOUNT_INACTIVE: "Akkaunt faol emas, markazga murojaat qiling",
};

// Guard'lardan OLDIN ishlaydi: `Authorization: Bearer <token>` bo'lsa
// foydalanuvchini `req.user`ga yozadi. Shu tufayli global rate-limit ham
// foydalanuvchi bo'yicha hisoblay oladi (qarang: UserThrottlerGuard).
// Token noto'g'ri bo'lsa hech narsa qilmaydi — 401 ni AuthGuard qaytaradi.
// Token bekor qilingan bo'lsa (boshqa qurilmadan kirilgan, faolsiz akkaunt) —
// HAR QANDAY so'rov darhol 401 + aniq kod oladi: eski qurilmadan yuborilgan
// javoblar va progress qabul qilinmaydi.
// Sayt foydalanuvchi uchun yopilgan bo'lsa — 403 SITE_CLOSED (sessiya o'chirilmaydi:
// admin ochganda o'zi ro'yxatdan o'tgan foydalanuvchi o'sha qurilmada davom etadi).
/**
 * Vaqtinchalik parol bilan kirgan seans (admin bergan): yangi parol qo'yilmaguncha
 * faqat shu so'rovlar ochiq — profil (/me), parolni almashtirish, chiqish, til va
 * ommaviy meta. Qolgani — 403 PASSWORD_CHANGE_REQUIRED (backendda ham yopiq).
 */
const MUST_CHANGE_ALLOWED: readonly [string, RegExp][] = [
  ["GET", /^\/me$/],
  ["POST", /^\/auth\/password$/],
  ["POST", /^\/auth\/logout$/],
  ["PUT", /^\/me\/language$/],
  ["GET", /^\/meta\//],
  ["POST", /^\/events(\/|$)/],
];

export function allowedDuringPasswordChange(method: string, url: string): boolean {
  const path = url.split("?")[0].replace(/\/+$/, "") || "/";
  return MUST_CHANGE_ALLOWED.some(([m, re]) => m === method.toUpperCase() && re.test(path));
}

export const PASSWORD_CHANGE_REQUIRED_ERROR = {
  statusCode: 403,
  code: "PASSWORD_CHANGE_REQUIRED",
  message: "Avval yangi parol qo'ying — vaqtinchalik parol bilan boshqa bo'limlar yopiq",
} as const;

@Injectable()
export class SessionMiddleware implements NestMiddleware {
  constructor(private readonly auth: AuthService) {}

  async use(req: RequestWithUser, _res: Response, next: NextFunction) {
    const header = req.headers.authorization;
    const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
    if (match) {
      try {
        const resolved = await this.auth.resolveToken(match[1]);
        if (resolved && "rejected" in resolved) {
          const code = resolved.rejected;
          if (code === "SITE_CLOSED") return next(new ForbiddenException(SITE_CLOSED_ERROR));
          return next(new UnauthorizedException({ statusCode: 401, code, message: REJECTION_MESSAGES[code] }));
        }
        req.user = resolved?.user;
        if (req.user?.mustChangePassword && !allowedDuringPasswordChange(req.method, req.originalUrl ?? req.url)) {
          return next(new ForbiddenException(PASSWORD_CHANGE_REQUIRED_ERROR));
        }
      } catch (err) {
        return next(err);
      }
    }
    next();
  }
}

import { Injectable, NestMiddleware, ServiceUnavailableException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

/** Javob kodi — frontend shu bo'yicha "texnik tanaffus" ekranini ko'rsatadi. */
export const SITE_MAINTENANCE = "SITE_MAINTENANCE";

export const SITE_MAINTENANCE_ERROR = {
  statusCode: 503,
  code: SITE_MAINTENANCE,
  message: "Sayt hozircha ish faoliyatida emas",
};

/** SITE_MAINTENANCE=true (yoki 1) — butun sayt vaqtincha to'xtatilgan. */
export function siteMaintenance(): boolean {
  const v = process.env.SITE_MAINTENANCE?.trim().toLowerCase();
  return v === "true" || v === "1";
}

// Tanaffusda ham ishlaydigan yo'llar: admin panel, to'lov tizimlarining
// server-server so'rovlari (Payme/Click — tranzaksiyalar yarim yo'lda qolmasin),
// cron va rasmlar (admin panel ko'rsatadi).
const ALLOWED_PREFIXES = ["/admin", "/payments/payme", "/payments/click", "/cron", "/media"];

function allowed(path: string): boolean {
  return ALLOWED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`));
}

// Texnik tanaffus: o'quvchi va mehmonlarning barcha so'rovlari (sessiyali yoki
// sessiyasiz) 503 SITE_MAINTENANCE oladi. Ma'lumotlar, sessiyalar va to'lovlarga
// tegilmaydi — env o'chirilgach hamma o'z joyidan davom etadi.
@Injectable()
export class MaintenanceMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    if (!siteMaintenance() || req.method === "OPTIONS" || allowed(req.originalUrl)) return next();
    res.setHeader("Retry-After", "3600");
    next(new ServiceUnavailableException(SITE_MAINTENANCE_ERROR));
  }
}

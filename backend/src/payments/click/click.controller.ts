import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { requestIp } from "../../common/request-ip";
import { ClickService } from "./click.service";

/**
 * Click Shop API. Tana application/x-www-form-urlencoded (JSON ham qabul qilinadi).
 * Avtorizatsiya yo'q — faqat sign_string. Xatolar ham HTTP 200 bilan qaytadi.
 */
@Controller("payments/click")
// Click bir nechta IP'dan so'rov yuboradi — haqiqiy IP bo'yicha keng limit.
@Throttle({ default: { limit: 600, ttl: 60_000, getTracker: (req) => `click:${requestIp(req as unknown as Request)}` } })
export class ClickController {
  constructor(private readonly click: ClickService) {}

  @Post("prepare")
  @HttpCode(200)
  prepare(@Body() body: unknown) {
    return this.click.prepare(body);
  }

  @Post("complete")
  @HttpCode(200)
  complete(@Body() body: unknown) {
    return this.click.complete(body);
  }
}

import { Body, Controller, Headers, HttpCode, NotFoundException, Post, UnauthorizedException } from "@nestjs/common";
import { SkipThrottle, Throttle } from "@nestjs/throttler";
import { IsString, Matches, MaxLength } from "class-validator";
import { timingSafeEqual } from "node:crypto";
import { PASSWORD_MAX_LENGTH } from "../common/password-policy";
import { LinkTokenService } from "./link-token.service";
import { TelegramBotService, type TgUpdate } from "./telegram-bot.service";
import { telegramConfig } from "./telegram.config";

export class LinkTokenDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token: string;
}

export class LinkCompleteDto extends LinkTokenDto {
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH * 4)
  password: string;

  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH * 4)
  passwordConfirm: string;
}

function sameSecret(a: string | undefined, b: string): boolean {
  if (!a) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

@Controller()
export class TelegramController {
  constructor(
    private readonly bot: TelegramBotService,
    private readonly links: LinkTokenService,
  ) {}

  /**
   * Telegram webhook. Maxfiy sarlavha (X-Telegram-Bot-Api-Secret-Token) majburiy.
   * Sozlanmagan bo'lsa — 404 (bot o'chiq). Takror update_id bajarilmaydi. Tana validatsiyasiz
   * (Telegram maydonlari ko'p) — faqat kerakli maydonlar o'qiladi.
   */
  @Post("telegram/webhook")
  @HttpCode(200)
  @SkipThrottle()
  async webhook(@Headers("x-telegram-bot-api-secret-token") secret: string | undefined, @Body() body: unknown) {
    const cfg = telegramConfig();
    if (!cfg) throw new NotFoundException();
    if (!sameSecret(secret, cfg.webhookSecret)) throw new UnauthorizedException();
    const u = body as TgUpdate;
    if (!u || typeof u.update_id !== "number") return { ok: true };
    if (!(await this.bot.claimUpdate(u.update_id))) return { ok: true, duplicate: true };
    await this.bot.handle(cfg, u);
    return { ok: true };
  }

  /** Parol o'rnatish sahifasi ochilganda — havola sarflanmaydi. */
  @Post("auth/telegram-link/inspect")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  inspect(@Body() body: LinkTokenDto) {
    return this.links.inspect(body.token);
  }

  @Post("auth/telegram-link/complete")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  complete(@Body() body: LinkCompleteDto, @Headers("user-agent") ua: string | undefined) {
    return this.links.complete(body.token, body.password, body.passwordConfirm, ua);
  }
}

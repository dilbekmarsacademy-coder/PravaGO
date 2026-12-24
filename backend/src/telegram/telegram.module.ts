import { Module } from "@nestjs/common";
import { LinkTokenService } from "./link-token.service";
import { TelegramBotService } from "./telegram-bot.service";
import { TelegramController } from "./telegram.controller";

/** v2 6-bosqich: Telegram bot (ro'yxatdan o'tish va parol tiklash havolasi). */
@Module({
  controllers: [TelegramController],
  providers: [TelegramBotService, LinkTokenService],
})
export class TelegramModule {}

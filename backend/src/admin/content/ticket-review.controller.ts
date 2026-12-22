import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ArrayMaxSize, IsArray, IsString, MaxLength } from "class-validator";
import { OptionsEditDto } from "../../common/option-edit.dto";
import { MAX_OPTIONS } from "../../common/option-plan";
import { AdminGuard, CurrentAdmin, RequestIp, RequirePermission } from "../admin.guard";
import type { AdminUser } from "../admin-request";
import { TicketReviewService } from "./ticket-review.service";

class TicketOptionsEditDto extends OptionsEditDto {
  /** Admin ko'rgan variantlar id'lari (tartib bilan) — eskirgan ko'rinish ustidan yozilmasin. */
  @IsArray()
  @ArrayMaxSize(MAX_OPTIONS)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  expectedOptionIds: string[];
}

/**
 * Chiqarilgan biletlarni ko'rib chiqish ("Yangi testlar" → "Biletlar" → "Ko'rib chiqish").
 * Biletlar "Yangi testlar" bo'limida boshqariladi — huquq ham o'sha ("new-tests"; OWNER/DEVELOPER).
 */
@Controller("admin/tickets")
@UseGuards(AdminGuard)
@RequirePermission("new-tests")
export class AdminTicketReviewController {
  constructor(private readonly tickets: TicketReviewService) {}

  @Get(":id")
  ticket(@Param("id", ParseUUIDPipe) id: string) {
    return this.tickets.ticket(id);
  }

  @Put(":id/questions/:qid/options")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  editOptions(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("qid", ParseUUIDPipe) qid: string,
    @Body() body: TicketOptionsEditDto,
    @CurrentAdmin() admin: AdminUser,
    @RequestIp() ip: string,
  ) {
    return this.tickets.editOptions(admin, ip, id, qid, {
      options: body.options.map((o) => ({ from: o.from ?? null, text: o.text, lang: o.lang })),
      correctIndex: body.correctIndex,
      expectedOptionIds: body.expectedOptionIds,
    });
  }

  @Post(":id/questions/:qid/confirm-explanation")
  @HttpCode(200)
  confirmExplanation(@Param("id", ParseUUIDPipe) id: string, @Param("qid", ParseUUIDPipe) qid: string, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.tickets.confirmExplanation(admin, ip, id, qid);
  }

  @Post(":id/questions/:qid/undo")
  @HttpCode(200)
  undo(@Param("id", ParseUUIDPipe) id: string, @Param("qid", ParseUUIDPipe) qid: string, @CurrentAdmin() admin: AdminUser, @RequestIp() ip: string) {
    return this.tickets.undo(admin, ip, id, qid);
  }
}

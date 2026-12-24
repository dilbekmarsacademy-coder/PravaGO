import { Controller, Get, Header, UseGuards } from "@nestjs/common";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { SessionUser } from "../auth/auth.service";
import { ReferenceService } from "./reference.service";

/** Qoidalar va belgilar — faqat kirgan foydalanuvchilarga (bepul). */
@Controller("reference")
@UseGuards(AuthGuard)
export class ReferenceController {
  constructor(private readonly reference: ReferenceService) {}

  @Get()
  async meta(@CurrentUser() user: SessionUser) {
    await this.reference.assertSignedIn(user.id);
    return this.reference.meta();
  }

  @Get("rules")
  @Header("Cache-Control", "private, max-age=3600")
  async rules(@CurrentUser() user: SessionUser) {
    await this.reference.assertSignedIn(user.id);
    return this.reference.rules();
  }

  @Get("signs")
  @Header("Cache-Control", "private, max-age=3600")
  async signs(@CurrentUser() user: SessionUser) {
    await this.reference.assertSignedIn(user.id);
    return this.reference.signs();
  }

  @Get("fines")
  @Header("Cache-Control", "private, max-age=3600")
  async fines(@CurrentUser() user: SessionUser) {
    await this.reference.assertSignedIn(user.id);
    return this.reference.fines();
  }
}

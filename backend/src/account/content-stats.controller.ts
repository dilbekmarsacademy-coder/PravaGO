import { Controller, Get, Header } from "@nestjs/common";
import { KabinetService, type ContentStatsDto } from "./kabinet.service";

/**
 * Ommaviy: bosh sahifadagi "N ta bilet, M ta savol" — qo'lda yozilgan son o'rniga.
 * Sessiya talab qilinmaydi; faqat sonlar (savol matni yoki javob yo'q). Serverda 5 daqiqa,
 * CDN'da 1 soat keshlanadi.
 */
@Controller("meta")
export class ContentStatsController {
  constructor(private readonly kabinet: KabinetService) {}

  @Get("content-stats")
  @Header("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400")
  stats(): Promise<ContentStatsDto> {
    return this.kabinet.contentStats();
  }
}

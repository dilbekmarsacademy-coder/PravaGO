import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import rules from "./data/rules.json";
import signs from "./data/signs.json";
import signImages from "./data/sign-images.json";
import fines from "./data/fines.json";
import { BHM, POPULAR_FINE_ARTICLES, tabEnabled } from "./reference.config";

/**
 * Ma'lumotlar `scripts/reference/lex-extract.py` bilan FAQAT lex.uz dan olinadi (qo'lda tahrir qilinmaydi).
 * Barcha kirgan (ro'yxatdan o'tgan yoki markaz) foydalanuvchilarga bepul — obuna tekshirilmaydi.
 */
@Injectable()
export class ReferenceService {
  constructor(private readonly prisma: PrismaService) {}

  async assertSignedIn(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { registeredAt: true, type: true } });
    if (!user || (!user.registeredAt && user.type !== "CENTER")) {
      throw new ForbiddenException({ statusCode: 403, code: "NOT_REGISTERED", message: "Avval ro'yxatdan o'ting" });
    }
  }

  meta() {
    return {
      tabs: { rules: true, signs: tabEnabled("signs"), fines: tabEnabled("fines") },
    };
  }

  rules() {
    return rules;
  }

  signs() {
    if (!tabEnabled("signs")) throw new NotFoundException({ statusCode: 404, code: "NOT_AVAILABLE", message: "Bo'lim hali ochilmagan" });
    // Alohida belgi rasmlari — `scripts/reference/sign-crops.mjs` (lex.uz varaqlaridan kesilgan).
    return { ...signs, images: signImages.images };
  }

  fines() {
    if (!tabEnabled("fines")) throw new NotFoundException({ statusCode: 404, code: "NOT_AVAILABLE", message: "Bo'lim hali ochilmagan" });
    return { ...fines, bhm: BHM, popular: { articles: POPULAR_FINE_ARTICLES, needsReview: true } };
  }
}

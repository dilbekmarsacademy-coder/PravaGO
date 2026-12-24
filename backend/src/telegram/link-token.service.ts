import { BadRequestException, ConflictException, ForbiddenException, GoneException, Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { hashSecret } from "../admin/password";
import { hashToken } from "../auth/auth.service";
import { issuePasswordSession, type IssuedSession } from "../auth/session-issue";
import { linkReferralOnRegister } from "../community/referral.service";
import type { ExamStatus } from "../common/prices";
import { passwordProblems } from "../common/password-policy";
import { OFFER_VERSION } from "../common/registration";
import { PrismaService } from "../prisma/prisma.service";
import { tg } from "./telegram.api";
import { telegramConfig } from "./telegram.config";
import { BOT_TEXTS, type BotLang } from "./telegram.texts";

export const LINK_TTL_MS = 10 * 60 * 1000;

export interface RegisterLinkData {
  firstName: string;
  lastName: string;
  examStatus: ExamStatus;
  language: BotLang;
  consentAt: string;
  ref?: string | null;
}

const gone = () => new GoneException({ statusCode: 410, code: "LINK_INVALID", message: "Havola eskirgan yoki allaqachon ishlatilgan. Botdan yangisini oling" });

/** Token 32 bayt tasodifiy (base64url, 43 belgi). Bazada faqat sha256. */
export function newLinkToken(): string {
  return randomBytes(32).toString("base64url");
}

@Injectable()
export class LinkTokenService {
  private readonly logger = new Logger("TelegramLink");

  constructor(private readonly prisma: PrismaService) {}

  /** Yangi havola: shu chatning oldingi ishlatilmagan havolalari bekor qilinadi. */
  async issue(input: { purpose: "register" | "reset"; phone: string; chatId: bigint; userId?: string | null; data?: RegisterLinkData }): Promise<string> {
    const token = newLinkToken();
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.telegramLinkToken.updateMany({ where: { chatId: input.chatId, usedAt: null, expiresAt: { gt: now } }, data: { expiresAt: now } }),
      this.prisma.telegramLinkToken.create({
        data: {
          tokenHash: hashToken(token),
          purpose: input.purpose,
          phone: input.phone,
          chatId: input.chatId,
          userId: input.userId ?? null,
          data: (input.data ?? {}) as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(now.getTime() + LINK_TTL_MS),
        },
      }),
    ]);
    return token;
  }

  private async find(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const row = await this.prisma.telegramLinkToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) return null;
    return row;
  }

  /** Sahifa ochilganda: faqat tekshiradi, SARFLAMAYDI (havolani oldindan ko'rish ham shu). */
  async inspect(token: string): Promise<{ purpose: "register" | "reset"; firstName: string | null; expiresAt: Date }> {
    const row = await this.find(token);
    if (!row) throw gone();
    const data = row.data as Partial<RegisterLinkData>;
    let firstName = data.firstName ?? null;
    if (row.purpose === "reset" && row.userId) firstName = (await this.prisma.user.findUnique({ where: { id: row.userId }, select: { firstName: true } }))?.firstName ?? null;
    return { purpose: row.purpose as "register" | "reset", firstName, expiresAt: row.expiresAt };
  }

  /**
   * Parol saqlash — havola faqat shu yerda sarflanadi (atomik UPDATE: ikki parallel so'rovdan bittasi).
   * register: yangi akkaunt (telefon Telegram orqali tasdiqlangan). reset: yangi parol, barcha eski seanslar yopiladi.
   */
  async complete(token: string, password: string, passwordConfirm: string, userAgent: string | undefined): Promise<IssuedSession & { purpose: string }> {
    if (password !== passwordConfirm) throw new BadRequestException({ statusCode: 400, code: "PASSWORD_MISMATCH", message: "Parol va tasdig'i bir xil emas" });
    const problems = passwordProblems(password);
    if (problems.length) throw new BadRequestException({ statusCode: 400, code: "PASSWORD_WEAK", problems, message: "Parol kamida 8 belgi, katta va kichik harf hamda raqamdan iborat bo'lsin" });
    const row = await this.find(token);
    if (!row) throw gone();

    // Cheklovlar oldindan tekshiriladi — havola behuda sarflanmasin.
    if (row.purpose === "reset") {
      const u = row.userId ? await this.prisma.user.findUnique({ where: { id: row.userId }, select: { isActive: true, siteAccessBlocked: true, phone: true } }) : null;
      if (!u || u.phone !== row.phone) throw gone();
      if (!u.isActive || u.siteAccessBlocked) throw new ForbiddenException({ statusCode: 403, code: "ACCOUNT_RESTRICTED", message: "Akkaunt cheklangan. Admin bilan bog'laning" });
    } else if (await this.prisma.user.findUnique({ where: { phone: row.phone }, select: { id: true } })) {
      throw new ConflictException({ statusCode: 409, code: "PHONE_TAKEN", message: "Bu raqam allaqachon ro'yxatdan o'tgan" });
    }

    const passwordHash = await hashSecret(password);
    const ua = userAgent?.slice(0, 300) || null;
    const now = new Date();
    let user: { id: string; type: "SELF" | "CENTER" };
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const used = await tx.telegramLinkToken.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
        if (used.count !== 1) throw gone();
        if (row.purpose === "reset") {
          const u = await tx.user.update({ where: { id: row.userId! }, data: { passwordHash, passwordMustChange: false, phoneVerifiedAt: now }, select: { id: true, type: true } });
          await tx.session.deleteMany({ where: { userId: u.id } });
          return u;
        }
        const d = row.data as unknown as RegisterLinkData;
        const u = await tx.user.create({
          data: {
            phone: row.phone,
            passwordHash,
            firstName: d.firstName,
            lastName: d.lastName,
            examStatus: d.examStatus,
            preferredLanguage: d.language,
            phoneVerifiedAt: now,
            registeredAt: now,
            consentAt: new Date(d.consentAt),
            offerVersion: OFFER_VERSION,
            topicFlowGatingEnabled: true,
            lastActiveAt: now,
          },
          select: { id: true, type: true },
        });
        await tx.telegramLinkToken.update({ where: { id: row.id }, data: { userId: u.id } });
        return u;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new ConflictException({ statusCode: 409, code: "PHONE_TAKEN", message: "Bu raqam allaqachon ro'yxatdan o'tgan" });
      throw err;
    }
    if (row.purpose === "register") await linkReferralOnRegister(this.prisma, user.id, (row.data as unknown as RegisterLinkData).ref);
    const session = await issuePasswordSession(this.prisma, user, ua);
    await this.notify(row.chatId, row.purpose, (row.data as Partial<RegisterLinkData>).language);
    return { ...session, purpose: row.purpose };
  }

  /** Botga natija xabari (xato bo'lsa ham parol saqlangan — faqat log). */
  private async notify(chatId: bigint, purpose: string, lang?: BotLang) {
    const cfg = telegramConfig();
    if (!cfg) return;
    const chat = await this.prisma.telegramChat.findUnique({ where: { chatId }, select: { language: true } });
    const T = BOT_TEXTS[(chat?.language as BotLang) ?? lang ?? "uz-latn"] ?? BOT_TEXTS["uz-latn"];
    await this.prisma.telegramChat.updateMany({ where: { chatId }, data: { step: "done", flow: null, data: {} } });
    try {
      await tg(cfg, "sendMessage", {
        chat_id: chatId.toString(),
        text: purpose === "register" ? T.registered : T.passwordChanged,
        reply_markup: { inline_keyboard: [[{ text: T.cabinetBtn, url: `${cfg.siteUrl}/kabinet` }]] },
      });
    } catch (err) {
      this.logger.warn(err instanceof Error ? err.message : "notify failed");
    }
  }
}

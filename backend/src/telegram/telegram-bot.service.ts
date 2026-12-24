import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { EXAM_STATUSES, type ExamStatus } from "../common/prices";
import { passwordProblems } from "../common/password-policy";
import { normalizePhone } from "../common/phone";
import { PrismaService } from "../prisma/prisma.service";
import { LinkTokenService } from "./link-token.service";
import { TelegramApiError, isMember, tg } from "./telegram.api";
import type { TelegramConfig } from "./telegram.config";
import { BOT_LANGS, BOT_TEXTS, type BotLang, type BotTexts } from "./telegram.texts";

/** Bir foydalanuvchidan daqiqasiga shuncha update; ortig'i jim tashlanadi (bir marta ogohlantirish). */
export const BOT_RATE_PER_MINUTE = 20;
const NAME = /^[\p{L}][\p{L}\s'ʻʼ‘’`-]*$/u;
const START_PAYLOAD = /^(register|reset)(?:-([A-Za-z0-9]{8}))?$/;

interface TgUser { id: number; is_bot?: boolean }
interface TgMessage {
  message_id: number;
  from?: TgUser;
  chat: { id: number; type: string };
  text?: string;
  contact?: { phone_number: string; user_id?: number };
}
export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: { id: string; from: TgUser; data?: string; message?: TgMessage };
}

type Flow = "register" | "reset";
interface ChatData { phone?: string; firstName?: string; lastName?: string; examStatus?: ExamStatus; ref?: string | null }
type Chat = { chatId: bigint; language: string | null; flow: string | null; step: string; data: Prisma.JsonValue };

/** Matn parolga o'xshaydimi (sayt parol qoidasiga mos, bo'shliqsiz). */
export function looksLikePassword(text: string): boolean {
  const t = text.trim();
  return !/\s/.test(t) && !t.startsWith("/") && passwordProblems(t).length === 0;
}

@Injectable()
export class TelegramBotService {
  private readonly logger = new Logger("TelegramBot");

  constructor(
    private readonly prisma: PrismaService,
    private readonly links: LinkTokenService,
  ) {}

  /** Takror update — false (bajarilmaydi). Eski yozuvlar vaqti-vaqti bilan tozalanadi. */
  async claimUpdate(updateId: number): Promise<boolean> {
    const r = await this.prisma.telegramUpdate.createMany({ data: [{ updateId: BigInt(updateId) }], skipDuplicates: true });
    if (Math.random() < 0.01) await this.prisma.telegramUpdate.deleteMany({ where: { receivedAt: { lt: new Date(Date.now() - 7 * 86400_000) } } });
    return r.count === 1;
  }

  async handle(cfg: TelegramConfig, u: TgUpdate): Promise<void> {
    const msg = u.message ?? u.callback_query?.message;
    const from = u.message?.from ?? u.callback_query?.from;
    if (!msg || !from || from.is_bot || msg.chat.type !== "private") return;
    const chatId = BigInt(msg.chat.id);
    const chat = await this.loadChat(chatId);
    const allowed = await this.rate(chat);
    if (u.callback_query) await this.safe(cfg, "answerCallbackQuery", { callback_query_id: u.callback_query.id });
    if (allowed === "drop") return;
    const T = this.texts(chat);
    if (allowed === "warn") return void (await this.send(cfg, chatId, T.slowDown));

    try {
      if (u.callback_query) return await this.onCallback(cfg, chat, from, u.callback_query.data ?? "");
      const m = u.message!;
      if (m.contact) return await this.onContact(cfg, chat, from, m.contact);
      const text = m.text ?? "";
      if (text.startsWith("/start")) return await this.onStart(cfg, chat, text.slice(6).trim());
      // Parol hech qachon so'ralmaydi: parolga o'xshash matn o'chiriladi va ogohlantiriladi.
      if (looksLikePassword(text)) {
        await this.safe(cfg, "deleteMessage", { chat_id: chatId.toString(), message_id: m.message_id });
        return await this.send(cfg, chatId, T.passwordWarning);
      }
      return await this.onText(cfg, chat, text);
    } catch (err) {
      // Telegram xatosi (a'zolik tekshiruvi va h.k.) — tekshiruv chetlab o'tilmaydi.
      this.logger.warn(err instanceof Error ? err.message : String(err));
      const L = this.texts(chat); // til shu update'da tanlangan bo'lishi mumkin
      if (err instanceof TelegramApiError) await this.send(cfg, chatId, L.tryLater, { reply_markup: { inline_keyboard: [[{ text: L.checkBtn, callback_data: "check" }]] } });
    }
  }

  // ---------------- holat ----------------

  private async loadChat(chatId: bigint): Promise<Chat> {
    return this.prisma.telegramChat.upsert({ where: { chatId }, create: { chatId }, update: {} });
  }

  private async save(chat: Chat, patch: { language?: string | null; flow?: Flow | null; step?: string; data?: ChatData }) {
    Object.assign(chat, patch);
    await this.prisma.telegramChat.update({
      where: { chatId: chat.chatId },
      data: {
        ...(patch.language !== undefined ? { language: patch.language } : {}),
        ...(patch.flow !== undefined ? { flow: patch.flow } : {}),
        ...(patch.step !== undefined ? { step: patch.step } : {}),
        ...(patch.data !== undefined ? { data: patch.data as unknown as Prisma.InputJsonValue } : {}),
      },
    });
  }

  /** Daqiqalik oyna: limitgacha ok, limitdan keyingi birinchisi — warn, qolgani — drop. Atomik UPDATE. */
  private async rate(chat: Chat): Promise<"ok" | "warn" | "drop"> {
    const rows = await this.prisma.$queryRaw<{ rateCount: number }[]>`
      UPDATE "TelegramChat" SET
        "rateCount" = CASE WHEN "rateWindowAt" < now() - interval '1 minute' THEN 1 ELSE "rateCount" + 1 END,
        "rateWindowAt" = CASE WHEN "rateWindowAt" < now() - interval '1 minute' THEN now() ELSE "rateWindowAt" END
      WHERE "chatId" = ${chat.chatId}
      RETURNING "rateCount"`;
    const n = rows[0]?.rateCount ?? 1;
    return n <= BOT_RATE_PER_MINUTE ? "ok" : n === BOT_RATE_PER_MINUTE + 1 ? "warn" : "drop";
  }

  private texts(chat: Chat): BotTexts {
    return BOT_TEXTS[(chat.language as BotLang) ?? "uz-latn"] ?? BOT_TEXTS["uz-latn"];
  }
  private data(chat: Chat): ChatData {
    return (chat.data && typeof chat.data === "object" ? chat.data : {}) as ChatData;
  }

  // ---------------- qadamlar ----------------

  private async onStart(cfg: TelegramConfig, chat: Chat, payload: string) {
    const m = START_PAYLOAD.exec(payload);
    const flow: Flow = (m?.[1] as Flow) ?? "register";
    // Referal kodi (saytdagi ?ref) yo'qolmasin: yangi /start uni o'chirmaydi.
    const ref = m?.[2]?.toUpperCase() ?? this.data(chat).ref ?? null;
    await this.save(chat, { flow, step: "lang", data: { ref } });
    await this.send(cfg, chat.chatId, BOT_TEXTS["uz-latn"].chooseLang, {
      reply_markup: { inline_keyboard: [[{ text: "Lotin", callback_data: "lang:uz-latn" }, { text: "Кирилл", callback_data: "lang:uz-cyrl" }, { text: "Русский", callback_data: "lang:ru" }]] },
    });
  }

  private async onCallback(cfg: TelegramConfig, chat: Chat, from: TgUser, data: string) {
    const T = () => this.texts(chat);
    if (data.startsWith("lang:")) {
      const lang = data.slice(5) as BotLang;
      if (!BOT_LANGS.includes(lang)) return;
      await this.save(chat, { language: lang, step: "membership", ...(chat.flow ? {} : { flow: "register" }) });
      return this.checkMembership(cfg, chat, from);
    }
    if (data === "check") return this.checkMembership(cfg, chat, from);
    if (data === "flow:reset" || data === "flow:register") {
      const flow = data.slice(5) as Flow;
      const d = this.data(chat);
      // Raqam shu suhbatda allaqachon tasdiqlangan bo'lsa — qayta so'ralmaydi.
      if (d.phone && chat.step !== "lang" && chat.step !== "membership") {
        await this.save(chat, { flow });
        return this.afterPhone(cfg, chat, d.phone);
      }
      await this.save(chat, { flow, step: "membership" });
      return this.checkMembership(cfg, chat, from);
    }
    if (data.startsWith("exam:") && chat.step === "exam_status") {
      const status = data.slice(5) as ExamStatus;
      if (!EXAM_STATUSES.includes(status)) return;
      await this.save(chat, { step: "consent", data: { ...this.data(chat), examStatus: status } });
      return this.send(cfg, chat.chatId, T().askConsent, {
        reply_markup: { inline_keyboard: [[{ text: T().offerBtn, url: `${cfg.siteUrl}/oferta` }], [{ text: T().agreeBtn, callback_data: "consent" }]] },
      });
    }
    if (data === "consent" && chat.step === "consent") return this.issueRegister(cfg, chat);
  }

  private async checkMembership(cfg: TelegramConfig, chat: Chat, from: TgUser) {
    const T = this.texts(chat);
    if (!chat.language) return this.onStart(cfg, chat, chat.flow ?? "");
    // Ikkalasi ham tekshiriladi; xato bo'lsa — handle() "Birozdan keyin" deydi, o'tkazib yuborilmaydi.
    const [inChannel, inGroup] = await Promise.all([isMember(cfg, cfg.channelId, from.id), isMember(cfg, cfg.groupId, from.id)]);
    if (!inChannel || !inGroup) {
      await this.save(chat, { step: "membership" });
      return this.send(cfg, chat.chatId, chat.step === "membership" && (inChannel || inGroup) ? T.notMemberYet : T.joinBoth, {
        reply_markup: { inline_keyboard: [[{ text: T.channelBtn, url: cfg.channelUrl }, { text: T.groupBtn, url: cfg.groupUrl }], [{ text: T.checkBtn, callback_data: "check" }]] },
      });
    }
    await this.save(chat, { step: "phone" });
    return this.send(cfg, chat.chatId, T.askPhone, {
      reply_markup: { keyboard: [[{ text: T.phoneBtn, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
    });
  }

  private async onContact(cfg: TelegramConfig, chat: Chat, from: TgUser, contact: { phone_number: string; user_id?: number }) {
    const T = this.texts(chat);
    if (chat.step !== "phone") return this.send(cfg, chat.chatId, T.unknown);
    // Faqat o'zining kontakti (tugma bilan yuborilgan). Begona kontakt yoki user_id'siz — rad.
    if (contact.user_id !== from.id) return this.send(cfg, chat.chatId, T.foreignContact);
    const phone = normalizePhone(contact.phone_number.startsWith("+") ? contact.phone_number : `+${contact.phone_number}`);
    if (!phone || contact.phone_number.replace(/\D/g, "").length !== 12) return this.send(cfg, chat.chatId, T.notUzPhone, { reply_markup: { remove_keyboard: true } });
    await this.save(chat, { data: { ...this.data(chat), phone } });
    await this.send(cfg, chat.chatId, T.phoneConfirmed, { reply_markup: { remove_keyboard: true } });
    return this.afterPhone(cfg, chat, phone);
  }

  private async afterPhone(cfg: TelegramConfig, chat: Chat, phone: string) {
    const T = this.texts(chat);
    const user = await this.prisma.user.findUnique({ where: { phone }, select: { id: true, isActive: true, siteAccessBlocked: true } });
    if (chat.flow === "reset") {
      if (!user) {
        await this.save(chat, { step: "done" });
        return this.send(cfg, chat.chatId, T.notRegistered, { reply_markup: { inline_keyboard: [[{ text: T.registerBtn, callback_data: "flow:register" }]] } });
      }
      // Bloklangan / sayti yopilgan akkaunt — cheklov saqlanadi, havola berilmaydi.
      if (!user.isActive || user.siteAccessBlocked) {
        await this.save(chat, { step: "done" });
        return this.send(cfg, chat.chatId, T.accountLocked);
      }
      const token = await this.links.issue({ purpose: "reset", phone, chatId: chat.chatId, userId: user.id });
      await this.save(chat, { step: "done" });
      return this.sendLink(cfg, chat, T.setPasswordReset, token);
    }
    if (user) {
      await this.save(chat, { step: "done" });
      return this.send(cfg, chat.chatId, T.phoneTaken, {
        reply_markup: { inline_keyboard: [[{ text: T.loginBtn, url: `${cfg.siteUrl}/?kirish` }], [{ text: T.resetBtn, callback_data: "flow:reset" }]] },
      });
    }
    await this.save(chat, { step: "first_name" });
    return this.send(cfg, chat.chatId, T.askFirstName);
  }

  private async onText(cfg: TelegramConfig, chat: Chat, raw: string) {
    const T = this.texts(chat);
    const text = raw.trim().replace(/\s+/g, " ");
    if (chat.step === "phone") return this.send(cfg, chat.chatId, T.typedPhone);
    if (chat.step === "first_name" || chat.step === "last_name") {
      if (!text || text.length > 60 || !NAME.test(text)) return this.send(cfg, chat.chatId, T.badName);
      if (chat.step === "first_name") {
        await this.save(chat, { step: "last_name", data: { ...this.data(chat), firstName: text } });
        return this.send(cfg, chat.chatId, T.askLastName);
      }
      await this.save(chat, { step: "exam_status", data: { ...this.data(chat), lastName: text } });
      return this.send(cfg, chat.chatId, T.askExamStatus, {
        reply_markup: { inline_keyboard: EXAM_STATUSES.map((s) => [{ text: T.examStatuses[s], callback_data: `exam:${s}` }]) },
      });
    }
    return this.send(cfg, chat.chatId, T.unknown);
  }

  private async issueRegister(cfg: TelegramConfig, chat: Chat) {
    const T = this.texts(chat);
    const d = this.data(chat);
    if (!d.phone || !d.firstName || !d.lastName || !d.examStatus) return this.onStart(cfg, chat, "register");
    // Raqam shu orada band bo'lgan bo'lishi mumkin.
    if (await this.prisma.user.findUnique({ where: { phone: d.phone }, select: { id: true } })) return this.afterPhone(cfg, chat, d.phone);
    const token = await this.links.issue({
      purpose: "register",
      phone: d.phone,
      chatId: chat.chatId,
      data: { firstName: d.firstName, lastName: d.lastName, examStatus: d.examStatus, language: (chat.language as BotLang) ?? "uz-latn", consentAt: new Date().toISOString(), ref: d.ref ?? null },
    });
    await this.save(chat, { step: "done" });
    return this.sendLink(cfg, chat, T.setPasswordRegister, token);
  }

  private sendLink(cfg: TelegramConfig, chat: Chat, text: string, token: string) {
    // Token URL fragmentida (#) — serverga, loglarga va Referer sarlavhasiga tushmaydi.
    const url = `${cfg.siteUrl}/parol-ornatish#t=${token}`;
    return this.send(cfg, chat.chatId, text, { reply_markup: { inline_keyboard: [[{ text: this.texts(chat).setPasswordBtn, url }]] }, link_preview_options: { is_disabled: true } });
  }

  // ---------------- yuborish ----------------

  private async send(cfg: TelegramConfig, chatId: bigint, text: string, extra: Record<string, unknown> = {}) {
    await this.safe(cfg, "sendMessage", { chat_id: chatId.toString(), text, ...extra });
  }

  /** Javob yuborishdagi xato butun update'ni buzmaydi (faqat log, tokensiz). */
  private async safe(cfg: TelegramConfig, method: string, payload: Record<string, unknown>) {
    try {
      await tg(cfg, method, payload);
    } catch (err) {
      this.logger.warn(err instanceof Error ? err.message : `${method} failed`);
    }
  }
}

// Telegram bot sozlamasi (env). Biror majburiy qiymat yetishmasa bot O'CHIQ: webhook 404,
// sayt odatdagidek ishlaydi. Token hech qachon logga yoki javobga chiqmaydi.

export interface TelegramConfig {
  token: string;
  webhookSecret: string;
  channelId: string;
  groupId: string;
  channelUrl: string;
  groupUrl: string;
  /** Sayt manzili, masalan https://www.pravaishonch.uz — parol o'rnatish havolasi shundan quriladi. */
  siteUrl: string;
  /** Telegram Bot API manzili (testlarda soxta server). */
  apiBase: string;
}

export const TELEGRAM_ENV = {
  token: "TELEGRAM_BOT_TOKEN",
  webhookSecret: "TELEGRAM_WEBHOOK_SECRET",
  channelId: "TELEGRAM_CHANNEL_ID",
  groupId: "TELEGRAM_GROUP_ID",
  channelUrl: "TELEGRAM_CHANNEL_INVITE_URL",
  groupUrl: "TELEGRAM_GROUP_INVITE_URL",
  siteUrl: "SITE_URL",
} as const;

const CHAT_ID = /^-?\d{5,20}$|^@[A-Za-z0-9_]{5,32}$/;

export function telegramConfig(): TelegramConfig | null {
  const v = Object.fromEntries(Object.entries(TELEGRAM_ENV).map(([k, name]) => [k, process.env[name]?.trim() ?? ""])) as Record<keyof typeof TELEGRAM_ENV, string>;
  if (Object.values(v).some((x) => !x)) return null;
  if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(v.token)) return null;
  // Telegram secret_token: 1–256 belgi, A-Z a-z 0-9 _ -
  if (!/^[A-Za-z0-9_-]{16,256}$/.test(v.webhookSecret)) return null;
  if (!CHAT_ID.test(v.channelId) || !CHAT_ID.test(v.groupId)) return null;
  if (![v.channelUrl, v.groupUrl, v.siteUrl].every((u) => /^https:\/\//.test(u) || (process.env.VITEST && /^http:\/\/(localhost|127\.0\.0\.1)/.test(u)))) return null;
  return { ...v, siteUrl: v.siteUrl.replace(/\/$/, ""), apiBase: (process.env.TELEGRAM_API_BASE?.trim() || "https://api.telegram.org").replace(/\/$/, "") };
}

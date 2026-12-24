import type { TelegramConfig } from "./telegram.config";

/** Telegram API xatosi. Xabarda token yoki URL yo'q. */
export class TelegramApiError extends Error {
  constructor(
    readonly method: string,
    readonly status: number,
    readonly description: string,
  ) {
    super(`Telegram ${method}: ${status} ${description}`.slice(0, 300));
  }
}

const TIMEOUT_MS = 8000;

/** Sinov muhitida (STAGING=true) har bir bot xabari shu belgi bilan boshlanadi. */
export const STAGING_MARK = "🧪 SINOV";

function withMark(method: string, payload: Record<string, unknown>) {
  if (method !== "sendMessage" || process.env.STAGING !== "true" || typeof payload.text !== "string") return payload;
  return { ...payload, text: `${STAGING_MARK}\n${payload.text}` };
}

/** Bot API chaqiruvi. Tarmoq/timeout xatosi ham TelegramApiError (status 0) — token sizmaydi. */
export async function tg<T = unknown>(cfg: TelegramConfig, method: string, payload: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${cfg.apiBase}/bot${cfg.token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(withMark(method, payload)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new TelegramApiError(method, 0, err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network");
  }
  let body: { ok?: boolean; result?: T; description?: string } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    // JSON emas
  }
  if (!res.ok || !body.ok) throw new TelegramApiError(method, res.status, (body.description ?? "error").slice(0, 200));
  return body.result as T;
}

export type MemberStatus = "creator" | "administrator" | "member" | "restricted" | "left" | "kicked";

/** A'zomi: member/administrator/creator, yoki restricted + is_member. */
export async function isMember(cfg: TelegramConfig, chatId: string, userId: number): Promise<boolean> {
  const m = await tg<{ status: MemberStatus; is_member?: boolean }>(cfg, "getChatMember", { chat_id: chatId, user_id: userId });
  return m.status === "creator" || m.status === "administrator" || m.status === "member" || (m.status === "restricted" && m.is_member === true);
}

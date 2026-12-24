// Kanal va guruh chat ID'larini aniqlash (lokal, hech narsa saqlamaydi).
// Ishlatish: cd backend && npm run -s telegram:chat-ids
// Oldin kanalga va guruhga biror xabar yozing (bot u yerda admin bo'lsin).
import { botApi, readHidden } from "./telegram/hidden-input";

interface Chat { id: number; type: string; title?: string; username?: string }
interface Update { message?: { chat: Chat }; channel_post?: { chat: Chat }; my_chat_member?: { chat: Chat }; edited_channel_post?: { chat: Chat } }

async function main() {
  const token = await readHidden("Bot tokeni (ko'rinmaydi): ");
  if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(token)) throw new Error("Token formati noto'g'ri");
  const me = await botApi<{ id: number; username: string }>(token, "getMe");
  console.log(`Bot: @${me.username}`);
  const hook = await botApi<{ url: string; pending_update_count: number }>(token, "getWebhookInfo");
  if (hook.url) {
    console.log(`\n⚠️  Webhook o'rnatilgan (${new URL(hook.url).host}). Webhook bor paytda getUpdates ishlamaydi —`);
    console.log("   chat ID'larni ko'rish uchun webhook vaqtincha o'chirilishi kerak (npm run -s telegram:webhook -- delete). Hech narsa o'zgartirilmadi.");
    return;
  }
  // offset berilmaydi — update'lar "o'qilgan" deb belgilanmaydi.
  const updates = await botApi<Update[]>(token, "getUpdates", { limit: 100, allowed_updates: ["message", "channel_post", "my_chat_member"] });
  const chats = new Map<number, Chat>();
  for (const u of updates) for (const c of [u.message?.chat, u.channel_post?.chat, u.edited_channel_post?.chat, u.my_chat_member?.chat]) if (c && c.type !== "private") chats.set(c.id, c);
  if (!chats.size) {
    console.log("\nKanal yoki guruhdan xabar topilmadi. Kanalga va guruhga yangi xabar yozib, skriptni qayta ishga tushiring.");
    return;
  }
  console.log("\nChat ID | turi | nomi | bot holati");
  for (const c of chats.values()) {
    let status = "?";
    try {
      status = (await botApi<{ status: string }>(token, "getChatMember", { chat_id: c.id, user_id: me.id })).status;
    } catch (e) {
      status = `tekshirib bo'lmadi (${e instanceof Error ? e.message : "xato"})`;
    }
    const admin = status === "administrator" || status === "creator";
    console.log(`${c.id} | ${c.type} | ${c.title ?? c.username ?? "—"} | ${status}${admin ? " ✅ admin" : " ⚠️ admin emas"}`);
  }
  console.log("\nKanal ID → TELEGRAM_CHANNEL_ID, guruh (supergroup) ID → TELEGRAM_GROUP_ID.");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "Xato");
  process.exitCode = 1;
});

// Webhook: holatini ko'rish, o'rnatish, o'chirish. Token va maxfiy kalit yashirin kiritiladi.
// npm run -s telegram:webhook -- info
// npm run -s telegram:webhook -- set https://pravatayyor-backend-staging.vercel.app
// npm run -s telegram:webhook -- delete
import { botApi, readHidden } from "./telegram/hidden-input";

async function main() {
  const [cmd, base] = process.argv.slice(2);
  if (!["info", "set", "delete"].includes(cmd ?? "")) throw new Error("Buyruq: info | set <backend-manzil> | delete");
  const token = await readHidden("Bot tokeni (ko'rinmaydi): ");
  if (cmd === "info") {
    const h = await botApi<{ url: string; pending_update_count: number; last_error_message?: string }>(token, "getWebhookInfo");
    console.log(h.url ? `Webhook: ${h.url}\nKutilayotgan update: ${h.pending_update_count}${h.last_error_message ? `\nOxirgi xato: ${h.last_error_message}` : ""}` : "Webhook o'rnatilmagan");
    return;
  }
  if (cmd === "delete") {
    await botApi(token, "deleteWebhook", { drop_pending_updates: false });
    console.log("Webhook o'chirildi");
    return;
  }
  if (!base || !/^https:\/\/[^/]+$/.test(base.replace(/\/$/, ""))) throw new Error("Backend manzili https://... ko'rinishida (yo'lsiz)");
  const secret = await readHidden("TELEGRAM_WEBHOOK_SECRET (ko'rinmaydi): ");
  if (!/^[A-Za-z0-9_-]{16,256}$/.test(secret)) throw new Error("Maxfiy kalit: 16–256 belgi, A-Z a-z 0-9 _ -");
  const url = `${base.replace(/\/$/, "")}/telegram/webhook`;
  await botApi(token, "setWebhook", { url, secret_token: secret, allowed_updates: ["message", "callback_query"], drop_pending_updates: true, max_connections: 10 });
  console.log(`Webhook o'rnatildi: ${url}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "Xato");
  process.exitCode = 1;
});

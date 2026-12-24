// Bot menyusi (/start) va tavsifi — 3 tilda. Token stdin'dan yoki yashirin kiritiladi.
// npm run -s telegram:profile -- sinov  < token-fayl   (tavsifda "SINOV" belgisi)
// npm run -s telegram:profile -- asosiy < token-fayl   (haqiqiy sayt)
// Telegram o'zbek tilini bitta kod (uz) bilan ajratadi — shuning uchun unda lotin va kirill birga.
import { botApi, readHidden } from "./telegram/hidden-input";

const LATN = "Prava Ishonch — haydovchilik imtihoniga tayyorlov sayti. Bot orqali ro'yxatdan o'tish va parolni tiklash mumkin. Bot parolingizni hech qachon so'ramaydi.";
const CYRL = "Prava Ishonch — ҳайдовчилик имтиҳонига тайёрлов сайти. Бот орқали рўйхатдан ўтиш ва паролни тиклаш мумкин. Бот паролингизни ҳеч қачон сўрамайди.";
const RU = "Prava Ishonch — подготовка к экзамену на права. Через бота можно зарегистрироваться и восстановить пароль. Бот никогда не спрашивает пароль.";

const PROFILE = [
  { code: "", command: "Boshlash · Бошлаш · Начать", short: "Ro'yxatdan o'tish va parolni tiklash · Рўйхатдан ўтиш · Регистрация и пароль", full: [LATN, CYRL, RU] },
  { code: "uz", command: "Boshlash · Бошлаш", short: "Ro'yxatdan o'tish va parolni tiklash · Рўйхатдан ўтиш ва паролни тиклаш", full: [LATN, CYRL] },
  { code: "ru", command: "Начать", short: "Регистрация и восстановление пароля Prava Ishonch", full: [RU] },
];

async function main() {
  const mode = process.argv[2];
  if (mode !== "sinov" && mode !== "asosiy") throw new Error("Rejim: sinov | asosiy");
  const mark = mode === "sinov" ? "🧪 SINOV · " : "";
  const token = await readHidden("Bot tokeni (ko'rinmaydi): ");
  for (const p of PROFILE) {
    const lang = p.code ? { language_code: p.code } : {};
    const description = mark + p.full.join("\n\n");
    const short_description = mark + p.short;
    // Telegram cheklovi: 512 va 120 belgi.
    if (description.length > 512 || short_description.length > 120) throw new Error(`Matn uzun: ${p.code || "standart"}`);
    await botApi(token, "setMyCommands", { commands: [{ command: "start", description: p.command }], ...lang });
    await botApi(token, "setMyDescription", { description, ...lang });
    await botApi(token, "setMyShortDescription", { short_description, ...lang });
    const got = await botApi<{ command: string }[]>(token, "getMyCommands", lang);
    console.log(`${p.code || "standart"}: /${got.map((c) => c.command).join(", /")} — tayyor`);
  }
  await botApi(token, "setChatMenuButton", { menu_button: { type: "commands" } });
  console.log("Menyu tugmasi: buyruqlar");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "Xato");
  process.exitCode = 1;
});

// Vercel build: `prisma migrate deploy && nest build && npm run seed`.
//
// Himoya: backend'ning Preview muhiti hozir production bazasiga ulangan bo'lishi
// mumkin (Neon integratsiyasi). Shuning uchun migratsiya va seed FAQAT:
//   - production deploy'da (VERCEL_ENV=production — xatti-harakati avvalgidek), yoki
//   - staging bayrog'i yoqilganda (STAGING_DB_MIGRATIONS=true — alohida staging bazasi)
// ishlaydi. Qolgan hollarda (preview, development) faqat `nest build`.
//
// Lokal: `npm run vercel-build` — VERCEL_ENV yo'q, migratsiya va seed o'tkazib yuboriladi.

import { spawnSync } from "node:child_process";

export function shouldMigrate(env) {
  return env.VERCEL_ENV === "production" || env.STAGING_DB_MIGRATIONS === "true";
}

function run(command) {
  console.log(`> ${command}`);
  const result = spawnSync(command, { stdio: "inherit", shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const migrate = shouldMigrate(process.env);
  if (migrate) {
    // Staging loyihasi: avval baza haqiqatan staging ekanini tekshirish (scripts/staging-db-guard.mjs).
    if (process.env.STAGING === "true") run("node scripts/staging-db-guard.mjs");
    run("prisma migrate deploy");
    run("nest build");
    run("npm run seed");
  } else {
    console.log(`[vercel-build] VERCEL_ENV=${process.env.VERCEL_ENV ?? "(yo'q)"}: migratsiya va seed o'tkazib yuborildi (production emas, STAGING_DB_MIGRATIONS yoqilmagan).`);
    run("nest build");
  }
}

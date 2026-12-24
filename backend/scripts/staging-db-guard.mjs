// Staging himoyasi (STAGING=true bo'lganda, migratsiyadan OLDIN): staging loyihasining DATABASE_URL'i
// xato bilan production bazasiga qaragan bo'lsa, deploy to'xtaydi — v2 migratsiyalari production'ga tushmaydi.
// Ulanish manzili logga chiqmaydi; faqat baza nomi va sonlar.

import { PrismaClient } from "@prisma/client";

/** Staging'da shundan ko'p ro'yxatdan o'tgan foydalanuvchi bo'lsa — bu production bo'lishi mumkin. */
export const STAGING_MAX_USERS = Number(process.env.STAGING_MAX_USERS ?? 100);

export function verdict({ hasMigrations, users, payments }) {
  if (!hasMigrations) return { ok: true, message: "baza bo'sh — barcha migratsiyalar boshidan qo'llanadi" };
  if (users > STAGING_MAX_USERS || payments > 0) {
    return { ok: false, message: `bazada ${users} foydalanuvchi va ${payments} to'lov bor — bu staging bazasiga o'xshamaydi, deploy to'xtatildi` };
  }
  return { ok: true, message: `staging bazasi: ${users} foydalanuvchi, to'lov yo'q` };
}

async function main() {
  const db = new PrismaClient();
  try {
    const [{ name, migrations }] = await db.$queryRawUnsafe(
      `SELECT current_database() AS name, to_regclass('public."_prisma_migrations"') IS NOT NULL AS migrations`,
    );
    let users = 0;
    let payments = 0;
    if (migrations) {
      const exists = async (t) => (await db.$queryRawUnsafe(`SELECT to_regclass('public."${t}"') IS NOT NULL AS e`))[0].e;
      if (await exists("User")) users = Number((await db.$queryRawUnsafe(`SELECT COUNT(*)::int AS n FROM "User"`))[0].n);
      if (await exists("Payment")) payments = Number((await db.$queryRawUnsafe(`SELECT COUNT(*)::int AS n FROM "Payment"`))[0].n);
      if (await exists("Order")) payments += Number((await db.$queryRawUnsafe(`SELECT COUNT(*)::int AS n FROM "Order" WHERE status = 'PAID'`))[0].n);
    }
    const v = verdict({ hasMigrations: Boolean(migrations), users, payments });
    console.log(`[staging-guard] baza "${name}": ${v.message}`);
    if (!v.ok) process.exit(1);
  } finally {
    await db.$disconnect();
  }
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  main().catch((e) => {
    console.error(`[staging-guard] tekshirib bo'lmadi: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    process.exit(1);
  });
}

import type { PaymentProvider, Tariff } from "@prisma/client";
import { TARIFF_IDS } from "../../payments/tariffs";

// Onlayn to'lovlar (Payme, Click) daromadi — faqat PAID buyurtmalardan. Order.amount tiyinda,
// natija so'mda. Sinov foydalanuvchilari (PAYME_TEST_USERS) daromadga qo'shilmaydi, alohida ko'rsatiladi.

export const ONLINE_PROVIDERS = ["PAYME", "CLICK"] as const satisfies readonly PaymentProvider[];

export const PROVIDER_LABELS: Record<PaymentProvider, string> = { PAYME: "Payme", CLICK: "Click" };

export const ONLINE_TARIFF_LABELS: Record<Tariff, string> = {
  STANDART_7: "Standart · 7 kun",
  STANDART_14: "Standart · 14 kun",
  STANDART_30: "Standart · 30 kun",
  PREMIUM: "Premium",
  MENTOR: "Mentor",
};

/** SQL'dan: provayder × tarif × sinov belgisi bo'yicha yig'ma (summalar tiyinda). */
export interface RevenueRow {
  provider: string;
  tariff: string;
  test: boolean;
  count: number;
  amount: number;
  countToday: number;
  amountToday: number;
  count7d: number;
  amount7d: number;
  count30d: number;
  amount30d: number;
}

export interface Bucket {
  count: number;
  /** so'm */
  revenue: number;
}

export interface Periods {
  total: Bucket;
  today: Bucket;
  d7: Bucket;
  d30: Bucket;
}

export interface ProviderRevenue extends Periods {
  provider: PaymentProvider;
  label: string;
  byTariff: { tariff: Tariff; label: string; count: number; revenue: number }[];
}

export interface OnlineRevenue extends Periods {
  providers: ProviderRevenue[];
  /** Hisobga olinmagan sinov to'lovlari (PAYME_TEST_USERS) — butun davr. */
  excludedTest: Bucket;
  /** PAYME_TEST_USERS'dagi ID'lar soni (0 — sinov to'lovlari ajratilmaydi). */
  testUsers: number;
}

/** tiyin → so'm (tiyinsiz summalar butun bo'ladi). */
export function tiyinToSomNumber(tiyin: number): number {
  return Math.round(tiyin) / 100;
}

const bucket = (rows: RevenueRow[], c: (r: RevenueRow) => number, a: (r: RevenueRow) => number): Bucket => ({
  count: rows.reduce((s, r) => s + c(r), 0),
  revenue: tiyinToSomNumber(rows.reduce((s, r) => s + a(r), 0)),
});

function periods(rows: RevenueRow[]): Periods {
  return {
    total: bucket(rows, (r) => r.count, (r) => r.amount),
    today: bucket(rows, (r) => r.countToday, (r) => r.amountToday),
    d7: bucket(rows, (r) => r.count7d, (r) => r.amount7d),
    d30: bucket(rows, (r) => r.count30d, (r) => r.amount30d),
  };
}

export function buildOnlineRevenue(rows: RevenueRow[], testUsers: number): OnlineRevenue {
  const real = rows.filter((r) => !r.test);
  const providers = ONLINE_PROVIDERS.map((provider): ProviderRevenue => {
    const own = real.filter((r) => r.provider === provider);
    return {
      provider,
      label: PROVIDER_LABELS[provider],
      ...periods(own),
      byTariff: TARIFF_IDS.map((tariff) => {
        const b = bucket(own.filter((r) => r.tariff === tariff), (r) => r.count, (r) => r.amount);
        return { tariff, label: ONLINE_TARIFF_LABELS[tariff], ...b };
      }),
    };
  });
  return {
    ...periods(real.filter((r) => (ONLINE_PROVIDERS as readonly string[]).includes(r.provider))),
    providers,
    excludedTest: bucket(rows.filter((r) => r.test), (r) => r.count, (r) => r.amount),
    testUsers,
  };
}

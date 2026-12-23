"use client";

// "Obuna sotib olish": joriy holat, tariflar (to'lov oqimi o'zgarmagan), to'lov
// tarixi (faqat o'ziniki — backend sessiyadan), taklif va murojaat, savol-javob guruhi.

import { useEffect, useState } from "react";
import { CrownIcon, MessageSquareIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatNumber } from "@/lib/i18n/localized";
import { formatDateTime } from "@/lib/test/timer";
import { getKabinetProfile, getPaymentHistory, type KabinetProfile, type PaymentHistoryItem } from "@/lib/api/kabinet";
import { ADMIN_TELEGRAM_URL, QA_GROUP_URL } from "@/config/business";
import TariffCards from "@/components/tariffs/TariffCards";
import { TelegramIcon } from "@/components/shared/TelegramIcon";
import { buttonClasses } from "@/components/shared/Button";
import { useKabinet } from "@/components/kabinet/v2/KabinetContext";

const STATUS_TONE = { paid: "text-success bg-success/10", pending: "text-warning bg-warning/10", cancelled: "text-muted-foreground bg-muted" } as const;

export default function ObunaPage() {
  const { t, locale } = useLocale();
  const { access } = useKabinet();
  const [profile, setProfile] = useState<KabinetProfile | null>(null);
  const [history, setHistory] = useState<PaymentHistoryItem[] | null>(null);
  const [historyError, setHistoryError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getKabinetProfile().then((p) => !cancelled && setProfile(p)).catch(() => undefined);
    getPaymentHistory()
      .then((h) => !cancelled && setHistory(h))
      .catch(() => !cancelled && setHistoryError(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const sub = profile?.subscription;
  const expires = sub?.unlimited ? t.kv2.subscription.unlimited : sub?.expiresAt ? t.kv2.subscription.expires(formatDateTime(sub.expiresAt).split(",")[0]) : null;

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">{t.kv2.subscription.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.kv2.subscription.desc}</p>
      </header>

      <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-gold/30 bg-gradient-to-br from-gold/10 to-neon-orange/5 p-5" data-testid="subscription-current">
        <span className="flex size-11 items-center justify-center rounded-xl bg-gold/20 text-gold">
          <CrownIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{t.kv2.subscription.current}</p>
          <p className="font-display text-lg font-bold text-foreground">
            {t.kv2.tier[access.tier]}
            {sub && <span className="ml-2 text-sm font-medium text-muted-foreground">· {t.kv2.profile.statuses[sub.status]}</span>}
          </p>
          {expires && sub?.status !== "none" && <p className="text-sm text-gold">{expires}</p>}
        </div>
      </section>

      <section id="tariflar" className="scroll-mt-20" aria-labelledby="tariffs-title">
        <h2 id="tariffs-title" className="mb-4 font-display text-lg font-bold text-foreground sm:text-xl">{t.kv2.subscription.tariffs}</h2>
        <TariffCards />
      </section>

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="mb-4 font-display text-lg font-bold text-foreground sm:text-xl">{t.kv2.subscription.history}</h2>
        <div className="overflow-hidden rounded-2xl border border-border bg-card" data-testid="payment-history">
          {historyError && <p className="p-6 text-sm text-muted-foreground">{t.kv2.subscription.historyError}</p>}
          {!history && !historyError && <div className="skeleton-shimmer h-24" aria-hidden />}
          {history && history.length === 0 && <p className="p-6 text-sm text-muted-foreground" data-testid="payment-history-empty">{t.kv2.subscription.historyEmpty}</p>}
          {history && history.length > 0 && (
            // Kompyuterda jadval ko'rinishi, telefonda har to'lov alohida qator (ustunlar kesilmaydi).
            <ul role="list">
              <li className="hidden grid-cols-[1fr_1fr_1fr_auto] gap-4 border-b border-border px-4 py-3 text-xs text-muted-foreground sm:grid" aria-hidden>
                <span>{t.kv2.subscription.cols.date}</span>
                <span>{t.kv2.subscription.cols.method}</span>
                <span className="text-right">{t.kv2.subscription.cols.amount}</span>
                <span className="text-right">{t.kv2.subscription.cols.status}</span>
              </li>
              {history.map((row) => (
                <li key={row.id} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-b border-border px-4 py-3 text-sm last:border-0 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-center" data-testid="payment-row">
                  <span className="text-foreground tabular-nums">
                    <span className="sr-only">{t.kv2.subscription.cols.date}: </span>
                    {formatDateTime(row.date).split(",")[0]}
                  </span>
                  <span className="order-3 text-muted-foreground sm:order-none sm:text-foreground">
                    <span className="sr-only">{t.kv2.subscription.cols.method}: </span>
                    {t.kv2.subscription.methods[row.method]}
                  </span>
                  <span className="text-right font-semibold whitespace-nowrap text-foreground tabular-nums sm:font-normal">
                    <span className="sr-only">{t.kv2.subscription.cols.amount}: </span>
                    {t.kv2.subscription.sum(formatNumber(row.amount, locale))}
                  </span>
                  <span className="order-4 text-right sm:order-none">
                    <span className="sr-only">{t.kv2.subscription.cols.status}: </span>
                    <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap", STATUS_TONE[row.status])}>{t.kv2.subscription.statuses[row.status]}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5" data-testid="support-card">
          <div className="flex items-center gap-2">
            <MessageSquareIcon className="size-5 text-neon-orange" aria-hidden />
            <h2 className="font-display font-bold text-foreground">{t.kv2.subscription.support}</h2>
          </div>
          <p className="text-sm text-muted-foreground">{t.kv2.subscription.supportDesc}</p>
          <a href={ADMIN_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", size: "md", className: "self-start" })} data-testid="support-admin">
            <TelegramIcon className="size-4" />
            {t.kv2.subscription.supportCta}
            <span className="sr-only">{t.auth.opensInNewTab}</span>
          </a>
        </div>
        {QA_GROUP_URL && (
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5" data-testid="qa-card">
            <div className="flex items-center gap-2">
              <TelegramIcon className="size-5 text-[#229ED9]" />
              <h2 className="font-display font-bold text-foreground">{t.kv2.subscription.qa}</h2>
            </div>
            <p className="text-sm text-muted-foreground">{t.kv2.subscription.qaDesc}</p>
            <a href={QA_GROUP_URL} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", size: "md", className: "self-start" })}>
              <TelegramIcon className="size-4" />
              {t.kv2.subscription.qaCta}
              <span className="sr-only">{t.auth.opensInNewTab}</span>
            </a>
          </div>
        )}
      </section>
    </div>
  );
}

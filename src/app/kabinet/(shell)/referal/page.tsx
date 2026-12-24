"use client";

// Referal: shaxsiy havola (nusxalash), qo'shilganlar va to'lov qilganlar. Telefon ko'rsatilmaydi.

import { useCallback, useEffect, useState } from "react";
import { CopyIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { getReferral, type ReferralInfo } from "@/lib/api/community";
import { useLocale } from "@/lib/i18n/useLocale";
import { referralLink } from "@/lib/referral";
import { formatDateTime } from "@/lib/test/timer";
import { cn } from "@/lib/utils";
import { Button } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";

export default function ReferralPage() {
  const { t } = useLocale();
  const L = t.community.referral;
  const [data, setData] = useState<ReferralInfo | null>(null);
  const [error, setError] = useState(false);
  const [origin, setOrigin] = useState("");

  const load = useCallback(() => {
    setError(false);
    getReferral().then(setData).catch(() => setError(true));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
    load();
  }, [load]);

  const link = data && origin ? referralLink(origin, data.code) : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      showToast({ tone: "success", message: L.copied });
    } catch {
      showToast({ tone: "danger", message: L.copyFailed });
    }
  }

  return (
    <div className="flex flex-col gap-6" data-testid="referral-page">
      <header>
        <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold text-foreground sm:text-3xl">
          <UserPlusIcon className="size-6 text-neon-orange" aria-hidden />
          {L.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{L.desc}</p>
      </header>
      {error && (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5" role="alert">
          <p className="text-sm">{L.loadError}</p>
          <Button variant="secondary" size="sm" onClick={load}>{t.kv2.mockExam.retry}</Button>
        </div>
      )}
      {!data && !error && <div className="skeleton-shimmer h-40 rounded-2xl" aria-hidden />}
      {data && (
        <>
          <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
            <label htmlFor="ref-link" className="text-sm font-semibold text-foreground">{L.link}</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input id="ref-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2.5 font-mono text-sm text-foreground" data-testid="referral-link" />
              <Button onClick={copy} data-testid="referral-copy">
                <CopyIcon className="size-4" aria-hidden /> {L.copy}
              </Button>
            </div>
            <p className="mt-3 text-xs text-muted-foreground" data-testid="referral-no-bonus">{L.noBonus}</p>
          </section>

          <dl className="grid grid-cols-2 gap-3" data-testid="referral-counts">
            {[[L.joined, data.joined, "referral-joined"], [L.paid, data.paid, "referral-paid"]].map(([label, value, id]) => (
              <div key={id} className="rounded-2xl border border-border bg-card p-4">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 font-display text-2xl font-bold text-foreground" data-testid={id}>{value}</dd>
              </div>
            ))}
          </dl>

          <section aria-labelledby="ref-list" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
            <h2 id="ref-list" className="flex items-center gap-2 font-display font-bold text-foreground">
              <UsersIcon className="size-5 text-gold" aria-hidden /> {L.list}
            </h2>
            {data.items.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground" data-testid="referral-empty">{L.empty}</p>
            ) : (
              <ul className="mt-3 divide-y divide-border" data-testid="referral-list">
                {data.items.map((r, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <span className="font-semibold text-foreground">{r.name}</span>
                    <span className="flex items-center gap-3 text-xs text-muted-foreground">
                      {formatDateTime(r.joinedAt).split(",")[0]}
                      <span className={cn("rounded-full border px-2 py-0.5 font-semibold", r.paid ? "border-success/50 text-success" : "border-border")}>{r.paid ? L.statusPaid : L.statusJoined}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

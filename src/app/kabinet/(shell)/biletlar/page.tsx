"use client";

// Biletlar ro'yxati — hamma uchun ochiq (faqat nomi va savollar soni; javoblar yo'q).
// Obunasiz bilet bosilsa — "obuna kerak" oynasi; savollar backendda 403 PAYMENT_REQUIRED.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2Icon, LayersIcon, LockIcon, RotateCcwIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";
import { localize } from "@/lib/i18n/localized";
import { listCollectionGroups, type CollectionGroup, type CollectionSummary } from "@/lib/api/collections";
import { requestSubscriptionGate } from "@/lib/subscription-gate";
import { buttonClasses } from "@/components/shared/Button";
import { useKabinet } from "@/components/kabinet/v2/KabinetContext";

export default function BiletlarPage() {
  const { t } = useLocale();
  const [groups, setGroups] = useState<CollectionGroup[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    listCollectionGroups()
      .then(setGroups)
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const total = groups?.reduce((sum, g) => sum + g.tests.length, 0) ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">{t.kv2.tickets.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.kv2.tickets.desc}</p>
      </header>

      {error && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">{t.kv2.tickets.loadError}</p>
          <button type="button" onClick={load} className={buttonClasses({ variant: "secondary", size: "sm" })}>
            <RotateCcwIcon className="size-4" aria-hidden />
            {t.kv2.tickets.retry}
          </button>
        </div>
      )}

      {!groups && !error && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer h-24 rounded-2xl" />
          ))}
        </div>
      )}

      {groups && total === 0 && <p className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">{t.kv2.tickets.empty}</p>}

      {groups?.filter((g) => g.tests.length > 0).map((group) => (
        <section key={group.id} aria-label={group.name}>
          {groups.length > 1 && <h2 className="mb-3 font-display font-bold text-foreground">{group.name}</h2>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="ticket-list">
            {group.tests.map((ticket) => (
              <li key={ticket.slug}>
                <TicketCard ticket={ticket} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TicketCard({ ticket }: { ticket: CollectionSummary }) {
  const { t, locale } = useLocale();
  const { access } = useKabinet();
  const locked = !access.tests;
  const className = cn(
    "flex h-full w-full items-start gap-3 rounded-2xl border bg-card p-4 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
    ticket.passed ? "border-success/40" : "border-border",
    locked ? "hover:border-gold/50" : "hover:border-neon-orange/50",
  );
  const body = (
    <>
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", ticket.passed ? "bg-success/15 text-success" : "bg-neon-orange/15 text-neon-orange")}>
        {ticket.passed ? <CheckCircle2Icon className="size-5" aria-hidden /> : <LayersIcon className="size-5" aria-hidden />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground">{localize(ticket.title, locale)}</span>
        <span className="mt-1 block text-xs text-muted-foreground">
          {t.kv2.tickets.questions(ticket.questionCount)}
          {ticket.bestPercent !== null && <> · {t.kv2.tickets.best(ticket.bestPercent)}</>}
          {ticket.passed && <> · <span className="text-success">{t.kv2.tickets.passed}</span></>}
        </span>
      </span>
      {locked && <LockIcon className="mt-1 size-4 shrink-0 text-gold" aria-label={t.kv2.home.locked} />}
    </>
  );
  return locked ? (
    <button type="button" className={className} onClick={() => requestSubscriptionGate("subscription")} data-testid="ticket" data-locked="true">
      {body}
    </button>
  ) : (
    <Link href={`/test/${ticket.slug}`} className={className} data-testid="ticket">
      {body}
    </Link>
  );
}

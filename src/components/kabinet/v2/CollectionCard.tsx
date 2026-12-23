"use client";

// Bilet yoki "Yangi testlar" to'plamidagi test kartasi. Obunasizga qulf bilan — bosilsa "obuna kerak" oynasi.

import Link from "next/link";
import { CheckCircle2Icon, LayersIcon, LockIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";
import { localize } from "@/lib/i18n/localized";
import type { CollectionSummary } from "@/lib/api/collections";
import { requestSubscriptionGate } from "@/lib/subscription-gate";
import { useKabinet } from "@/components/kabinet/v2/KabinetContext";

export function CollectionCard({ item: ticket }: { item: CollectionSummary }) {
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

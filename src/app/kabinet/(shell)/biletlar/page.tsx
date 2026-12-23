"use client";

// Biletlar ro'yxati — FAQAT "Biletlar" guruhi (TestGroup.isTickets), raqam bo'yicha (backend tartiblaydi).
// Boshqa to'plamlar — "Yangi testlar" sahifasida. Hamma uchun ochiq (nomi va savollar soni; javoblar yo'q).
// Obunasiz bilet bosilsa — "obuna kerak" oynasi; savollar backendda 403 PAYMENT_REQUIRED.

import { useCallback, useEffect, useState } from "react";
import { RotateCcwIcon } from "lucide-react";
import { useLocale } from "@/lib/i18n/useLocale";
import { listCollectionGroups, type CollectionGroup } from "@/lib/api/collections";
import { buttonClasses } from "@/components/shared/Button";
import { CollectionCard } from "@/components/kabinet/v2/CollectionCard";

export default function BiletlarPage() {
  const { t } = useLocale();
  const [groups, setGroups] = useState<CollectionGroup[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    listCollectionGroups()
      .then((all) => setGroups(all.filter((g) => g.isTickets)))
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
                <CollectionCard item={ticket} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

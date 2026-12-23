"use client";

// "Yangi testlar": biletlar guruhidan tashqari barcha nashr qilingan to'plamlar
// (masalan "O'xshash savollar"). Biletlar — alohida "Biletlar" sahifasida.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon, RotateCcwIcon } from "lucide-react";
import { useLocale } from "@/lib/i18n/useLocale";
import { listCollectionGroups, type CollectionGroup } from "@/lib/api/collections";
import { buttonClasses } from "@/components/shared/Button";
import { CollectionCard } from "@/components/kabinet/v2/CollectionCard";

export default function NewTestsPage() {
  const { t } = useLocale();
  const labels = t.kabinet.newTests;
  const [groups, setGroups] = useState<CollectionGroup[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    listCollectionGroups()
      .then((all) => setGroups(all.filter((g) => !g.isTickets && g.tests.length > 0)))
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">{labels.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{labels.desc}</p>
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
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer h-24 rounded-2xl" />
          ))}
        </div>
      )}

      {groups && groups.length === 0 && (
        <p className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground" data-testid="new-tests-empty">{labels.empty}</p>
      )}

      {groups?.map((group) => (
        <section key={group.id} aria-label={group.name} data-testid="new-tests-group">
          <h2 className="mb-3 flex items-center justify-between gap-3 font-display font-bold text-foreground">
            <span className="min-w-0 break-words">{group.name}</span>
            <Link href={`/kabinet/yangi-testlar/${group.id}`} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
              {labels.tests(group.testCount)}
              <ChevronRightIcon className="size-3.5" aria-hidden />
            </Link>
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {group.tests.map((item) => (
              <li key={item.slug}>
                <CollectionCard item={item} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

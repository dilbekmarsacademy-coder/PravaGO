"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, FolderOpenIcon } from "lucide-react";
import { listCollectionGroups, type CollectionGroup } from "@/lib/api/collections";
import { useLocale } from "@/lib/i18n/useLocale";
import { CollectionCard } from "@/components/kabinet/v2/CollectionCard";

/** "Yangi testlar" to'plami ichidagi testlar (nashr qilinganlari). Biletlar guruhi — "Biletlar" sahifasida. */
export default function NewTestsGroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params);
  const { t } = useLocale();
  const labels = t.kabinet.newTests;
  const [group, setGroup] = useState<CollectionGroup | null | undefined>(undefined);

  useEffect(() => {
    listCollectionGroups()
      .then((groups) => setGroup(groups.find((g) => g.id === groupId) ?? null))
      .catch(() => setGroup(null));
  }, [groupId]);

  return (
    <div className="flex flex-col gap-5">
      <Link href={group?.isTickets ? "/kabinet/biletlar" : "/kabinet/yangi-testlar"} className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {group?.isTickets ? t.kv2.tickets.title : labels.back}
      </Link>
      {group === undefined ? (
        <div className="skeleton-shimmer h-40 rounded-2xl" />
      ) : (
        <>
          <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold break-words text-foreground" data-testid="group-name">
            <FolderOpenIcon className="size-5 shrink-0 text-brand" aria-hidden />
            {group?.name ?? labels.title}
          </h1>
          {!group || group.tests.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">{labels.groupEmpty}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.tests.map((c) => (
                <li key={c.slug} data-testid="group-test">
                  <CollectionCard item={c} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

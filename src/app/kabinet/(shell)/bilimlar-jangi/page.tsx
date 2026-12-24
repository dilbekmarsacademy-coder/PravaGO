"use client";

// "Bilimlar jangi": Top 10 / Top 100 va foydalanuvchining o'z o'rni. Ro'yxat ommaviy
// (CDN 2 daqiqa keshlaydi), faqat ism va familiya bosh harfi — telefon yoki ID yo'q.

import { useCallback, useEffect, useState } from "react";
import { InfoIcon, SwordsIcon } from "lucide-react";
import { getLeaderboard, getMyRank, type LeaderboardEntry } from "@/lib/api/community";
import { useLocale } from "@/lib/i18n/useLocale";
import { cn } from "@/lib/utils";
import { Button } from "@/components/shared/Button";
import UserAvatar from "@/components/kabinet/v2/UserAvatar";

const MEDAL = ["text-gold", "text-zinc-300", "text-amber-700"];

export default function BattlePage() {
  const { t } = useLocale();
  const L = t.community.battle;
  const [top, setTop] = useState<10 | 100>(10);
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [mine, setMine] = useState<{ hidden: boolean; entry: LeaderboardEntry | null } | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback((n: 10 | 100) => {
    setError(false);
    setEntries(null);
    getLeaderboard(n).then((r) => setEntries(r.entries)).catch(() => setError(true));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(top);
  }, [load, top]);
  useEffect(() => {
    getMyRank().then(setMine).catch(() => setMine(null));
  }, []);

  const myRank = mine?.entry?.rank;
  const inList = myRank !== undefined && entries?.some((e) => e.rank === myRank && e.name === mine?.entry?.name);

  return (
    <div className="flex flex-col gap-6" data-testid="battle-page">
      <header>
        <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold text-foreground sm:text-3xl">
          <SwordsIcon className="size-6 text-neon-orange" aria-hidden />
          {L.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{L.desc}</p>
      </header>

      <section className="rounded-2xl border border-gold/40 bg-card p-4 sm:p-5" data-testid="battle-me" aria-label={L.yourPlace}>
        {!mine && <div className="skeleton-shimmer h-12 rounded-xl" aria-hidden />}
        {mine?.hidden && <p className="text-sm text-muted-foreground">{L.hidden}</p>}
        {mine && !mine.hidden && !mine.entry && <p className="text-sm text-muted-foreground" data-testid="battle-not-ranked">{L.notRanked}</p>}
        {mine?.entry && (
          <div className="flex items-center gap-3">
            <span className="font-display text-3xl font-bold text-gold" data-testid="battle-my-rank">#{mine.entry.rank}</span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{L.yourPlace}</p>
              <p className="text-sm font-semibold text-foreground">
                {L.tests}: {mine.entry.tests} · {L.correct}: {mine.entry.correct} · {L.time}: {L.duration(mine.entry.timeSec)}
              </p>
            </div>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="inline-grid grid-cols-2 gap-1 rounded-2xl border border-border bg-card p-1">
          {([10, 100] as const).map((n) => (
            <button key={n} role="tab" type="button" aria-selected={top === n} onClick={() => setTop(n)} data-testid={`battle-top-${n}`}
              className={cn("rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", top === n ? "bg-gradient-to-r from-brand to-brand-2 text-brand-foreground" : "text-muted-foreground hover:text-foreground")}>
              {n === 10 ? L.top10 : L.top100}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{L.updated}</p>
      </div>

      {error && (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5" role="alert">
          <p className="text-sm">{L.loadError}</p>
          <Button variant="secondary" size="sm" onClick={() => load(top)}>{t.kv2.mockExam.retry}</Button>
        </div>
      )}
      {!entries && !error && <div className="skeleton-shimmer h-72 rounded-2xl" aria-hidden />}
      {entries && entries.length === 0 && <p className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-sm text-muted-foreground">{L.empty}</p>}
      {entries && entries.length > 0 && (
        <ol className="flex flex-col gap-2" data-testid="battle-list">
          {entries.map((e) => {
            const me = inList && e.rank === myRank;
            return (
              <li key={`${e.rank}-${e.name}`} className={cn("flex items-center gap-3 rounded-2xl border bg-card px-3 py-2.5 sm:px-4", me ? "border-gold/60 ring-1 ring-gold/40" : "border-border")} data-testid="battle-row" data-me={me || undefined}>
                <span className={cn("w-8 shrink-0 text-center font-display text-lg font-bold", MEDAL[e.rank - 1] ?? "text-muted-foreground")}>{e.rank}</span>
                <span className="relative">
                  <UserAvatar name={e.name} url={e.avatarUrl} />
                  <span className={cn("absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-card", e.online ? "bg-success" : "bg-muted-foreground/40")} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {e.name}
                    {me && <span className="ml-1.5 text-xs text-gold">({L.you})</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <span className="sr-only">{e.online ? L.online : L.offline} · </span>
                    <span aria-hidden className={e.online ? "text-success" : undefined}>{e.online ? L.online : L.offline}</span> · {L.time}: {L.duration(e.timeSec)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display text-lg font-bold text-foreground">{e.tests}</p>
                  <p className="text-[0.65rem] text-muted-foreground uppercase">{L.tests}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="flex gap-2 text-xs text-muted-foreground"><InfoIcon className="size-4 shrink-0" aria-hidden />{L.rules}</p>
    </div>
  );
}

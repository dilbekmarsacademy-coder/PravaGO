"use client";

// "Mening natijalarim": imtihon urinishlari va jami ko'rsatkichlar.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon, TrophyIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { getMockExamResults, type MockExamResults } from "@/lib/api/mock-exam";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatClock, formatDateTime } from "@/lib/test/timer";
import { Button, buttonClasses } from "@/components/shared/Button";

export default function ResultsPage() {
  const { t } = useLocale();
  const L = t.kv2.results;
  const M = t.kv2.mockExam;
  const [data, setData] = useState<MockExamResults | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    setError(false);
    getMockExamResults().then(setData).catch(() => setError(true));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-6" data-testid="results-page">
      <header>
        <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold text-foreground sm:text-3xl">
          <TrophyIcon className="size-6 text-neon-orange" aria-hidden />
          {L.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{L.desc}</p>
      </header>
      {error && (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5" role="alert">
          <p className="text-sm">{M.error}</p>
          <Button variant="secondary" size="sm" onClick={load}>
            {M.retry}
          </Button>
        </div>
      )}
      {!data && !error && <div className="skeleton-shimmer h-48 rounded-2xl" aria-hidden />}
      {data && data.attempts === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center" data-testid="results-empty">
          <TrophyIcon className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-display text-lg font-bold text-foreground">{L.empty}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{L.emptyDesc}</p>
          <Link href="/kabinet/imtihon-topshirish" className={buttonClasses({ className: "mt-2" })}>
            {L.startExam}
          </Link>
        </div>
      )}
      {data && data.attempts > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="results-totals">
            {[
              [L.attempts, String(data.attempts), ""],
              [L.passedCount, String(data.passed), ""],
              // Savollar soni hamma urinishda bir xil bo'lsa: "24/30 · 80%", aks holda faqat foiz.
              [L.average, data.averagePercent === null ? "—" : `${data.averagePercent}%`, data.sameTotal && data.averageCorrect !== null ? `${String(data.averageCorrect).replace(".", ",")}/${data.sameTotal}` : ""],
              [L.best, data.best ? `${data.best.percent}%` : "—", data.best && data.sameTotal ? `${data.best.correct}/${data.best.total}` : ""],
            ].map(([k, v, sub]) => (
              <div key={k} className="rounded-2xl border border-border bg-card px-4 py-3">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="font-mono text-2xl font-bold text-foreground tabular-nums">{v}</dd>
                {sub && <dd className="font-mono text-xs text-muted-foreground tabular-nums">{sub}</dd>}
              </div>
            ))}
          </dl>
          <ul className="flex flex-col gap-2" data-testid="results-list">
            {data.items.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/kabinet/imtihon-topshirish/${r.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3 transition-colors hover:border-brand/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                    <p className="text-sm font-semibold text-foreground">{formatDateTime(r.startedAt)}</p>
                    <p className="text-xs text-muted-foreground">
                      {M.stats.correct}: {r.correct} · {M.stats.wrong}: {r.wrong} · {M.stats.unanswered}: {r.unanswered} · {formatClock(r.durationSec)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      r.passed ? "bg-success/15 text-success" : "bg-danger/15 text-danger",
                    )}
                  >
                    {r.passed ? M.passed : M.failed}
                  </span>
                  <span className="text-right font-mono text-lg leading-tight font-bold text-foreground tabular-nums">
                    {r.correct}/{r.total}
                    <span className="block text-xs font-semibold text-muted-foreground">{r.total ? Math.round((r.correct / r.total) * 100) : 0}%</span>
                  </span>
                  <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

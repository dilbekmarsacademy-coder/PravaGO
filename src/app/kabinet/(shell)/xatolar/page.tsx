"use client";

// "Mening xato savollarim": yakunlangan imtihonlardagi xato va javobsiz savollar.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PartyPopperIcon, XCircleIcon } from "lucide-react";
import { getMockExamMistakes, type MockExamMistakes } from "@/lib/api/mock-exam";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatDateTime } from "@/lib/test/timer";
import { Button, buttonClasses } from "@/components/shared/Button";
import { ReviewItem } from "@/components/mock-exam/ReviewItem";

export default function MistakesPage() {
  const { t } = useLocale();
  const L = t.kv2.mistakes;
  const M = t.kv2.mockExam;
  const [data, setData] = useState<MockExamMistakes | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    setError(false);
    getMockExamMistakes().then(setData).catch(() => setError(true));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const empty = (testId: string, title: string, desc: string, Icon: typeof XCircleIcon) => (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center" data-testid={testId}>
      <Icon className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-display text-lg font-bold text-foreground">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{desc}</p>
      <Link href="/kabinet/imtihon-topshirish" className={buttonClasses({ className: "mt-2" })}>
        {L.takeExam}
      </Link>
    </div>
  );

  return (
    <div className="flex flex-col gap-6" data-testid="mistakes-page">
      <header>
        <h1 className="flex flex-wrap items-center gap-2.5 font-display text-2xl font-bold text-foreground sm:text-3xl">
          <XCircleIcon className="size-6 text-danger" aria-hidden />
          {L.title}
          {data && data.total > 0 && (
            <span className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 font-mono text-sm text-muted-foreground tabular-nums" data-testid="mistakes-count">
              {L.count(data.total)}
            </span>
          )}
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
      {data && data.exams === 0 && empty("mistakes-no-exam", L.noExam, L.noExamDesc, XCircleIcon)}
      {data && data.exams > 0 && data.total === 0 && empty("mistakes-none", L.none, L.noneDesc, PartyPopperIcon)}
      {data && data.total > 0 && (
        <div className="flex flex-col gap-3">
          {data.items.map((item) => (
            <ReviewItem key={`${item.attemptId}-${item.position}`} item={item} meta={L.examOn(formatDateTime(item.examDate))} />
          ))}
        </div>
      )}
    </div>
  );
}

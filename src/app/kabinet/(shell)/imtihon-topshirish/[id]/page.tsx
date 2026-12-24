"use client";

// Imtihon urinishi: davom etayotgan bo'lsa — savollar (vaqt serverda), yakunlangan
// bo'lsa — natija va tahlil. Boshqa foydalanuvchining urinishi — 404 (topilmadi).

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2Icon, CrownIcon, RotateCcwIcon, XCircleIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api/session";
import { getMockExam, getMockExamOverview, getMockExamReview, type MockExamReviewItem, type MockExamState, type MockExamSummary } from "@/lib/api/mock-exam";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatClock } from "@/lib/test/timer";
import { Button, buttonClasses } from "@/components/shared/Button";
import { MockExamSession } from "@/components/mock-exam/MockExamSession";
import { ReviewItem } from "@/components/mock-exam/ReviewItem";

export default function MockExamAttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useLocale();
  const L = t.kv2.mockExam;
  const [state, setState] = useState<MockExamState | null>(null);
  const [review, setReview] = useState<{ summary: MockExamSummary; items: MockExamReviewItem[] } | null>(null);
  /** Yana topshira oladimi: bepul urinish tugagan bo'lsa — "Obuna sotib olish". Aniqlanguncha null. */
  const [canRetry, setCanRetry] = useState<boolean | null>(null);
  const [error, setError] = useState<"notFound" | "other" | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const s = await getMockExam(id);
      setState(s);
      if (s.status !== "in_progress") {
        const [r, retry] = await Promise.all([
          getMockExamReview(id),
          // Xato bo'lsa — oddiy tugma: keyingi sahifa holatni o'zi tekshiradi.
          getMockExamOverview().then((o) => o.unlimited || (o.freeLeft ?? 0) > 0 || o.active !== null, () => true),
        ]);
        setCanRetry(retry);
        setReview(r);
      }
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? "notFound" : "other");
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (error) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5" role="alert" data-testid="mock-exam-error">
        <p className="text-sm text-foreground">{error === "notFound" ? t.kv2.results.empty : L.error}</p>
        <div className="flex gap-2">
          {error === "other" && (
            <Button variant="secondary" size="sm" onClick={load}>
              {L.retry}
            </Button>
          )}
          <Link href="/kabinet/imtihon-topshirish" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            {L.title}
          </Link>
        </div>
      </div>
    );
  }
  if (!state) return <div className="skeleton-shimmer h-96 rounded-2xl" aria-hidden />;
  if (state.status === "in_progress") return <MockExamSession initial={state} onDone={load} />;
  if (!review) return <div className="skeleton-shimmer h-96 rounded-2xl" aria-hidden />;

  const s = review.summary;
  return (
    <div className="flex flex-col gap-6" data-testid="mock-exam-result" data-passed={String(s.passed)}>
      <section className={cn("rounded-2xl border p-5 sm:p-6", s.passed ? "border-success/40 bg-success/10" : "border-danger/40 bg-danger/10")}>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{L.resultTitle}</p>
        <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-foreground">
          {s.passed ? <CheckCircle2Icon className="size-6 text-success" aria-hidden /> : <XCircleIcon className="size-6 text-danger" aria-hidden />}
          {s.passed ? L.passed : L.failed}
        </h1>
        {s.status === "expired" && <p className="mt-1 text-sm text-muted-foreground">{L.timeUp}</p>}
        <p className="mt-1 text-sm text-muted-foreground">{L.needCorrect(s.passCorrect, s.total)}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            [L.stats.correct, `${s.correct} / ${s.total}`],
            [L.stats.wrong, String(s.wrong)],
            [L.stats.unanswered, String(s.unanswered)],
            [L.stats.time, formatClock(s.durationSec)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-background/60 px-3 py-2.5">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-mono text-lg font-bold text-foreground tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          {canRetry === false ? (
            <Link href="/kabinet/obuna" className={buttonClasses({ size: "sm" })} data-testid="mock-exam-buy">
              <CrownIcon className="size-4" aria-hidden />
              {t.kv2.nav.subscription}
            </Link>
          ) : (
            <Link href="/kabinet/imtihon-topshirish" className={buttonClasses({ size: "sm" })} data-testid="mock-exam-again">
              <RotateCcwIcon className="size-4" aria-hidden />
              {L.again}
            </Link>
          )}
          <Link href="/kabinet/natijalar" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            {L.toResults}
          </Link>
          <Link href="/kabinet/xatolar" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            {L.toMistakes}
          </Link>
        </div>
      </section>
      <section aria-labelledby="review-title" className="flex flex-col gap-3">
        <h2 id="review-title" className="font-display text-lg font-bold text-foreground">
          {L.review}
        </h2>
        {review.items.map((item) => (
          <ReviewItem key={item.position} item={item} />
        ))}
      </section>
    </div>
  );
}

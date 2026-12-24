"use client";

// "Imtihon topshirish": shartlar, bepul urinish qoldig'i, tasdiqlab boshlash.
// Bitta faol urinish — bo'lsa "Davom ettirish". Bepul urinish tugagan bo'lsa — "Obuna sotib olish".

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpenCheckIcon, CheckIcon, CrownIcon, PlayIcon, TimerIcon } from "lucide-react";
import { ApiError } from "@/lib/api/session";
import { getMockExamOverview, startMockExam, type MockExamOverview } from "@/lib/api/mock-exam";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatClock } from "@/lib/test/timer";
import { requestSubscriptionGate } from "@/lib/subscription-gate";
import { cn } from "@/lib/utils";
import { Button, buttonClasses } from "@/components/shared/Button";
import { Modal } from "@/components/shared/Modal";

export default function MockExamPage() {
  const { t } = useLocale();
  const L = t.kv2.mockExam;
  const router = useRouter();
  const [data, setData] = useState<MockExamOverview | null>(null);
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(false);
    getMockExamOverview().then(setData).catch(() => setError(true));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const outOfFree = data !== null && !data.unlimited && (data.freeLeft ?? 0) <= 0;
  const notEnough = data !== null && data.available < data.settings.questions;

  function handleStartClick() {
    if (!data) return;
    if (data.active) return router.push(`/kabinet/imtihon-topshirish/${data.active.id}`);
    setConfirm(true);
  }

  async function start() {
    if (busy) return;
    setBusy(true);
    try {
      const s = await startMockExam();
      router.push(`/kabinet/imtihon-topshirish/${s.id}`);
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      // Ikkinchi qurilmada boshlangan — o'sha urinishga.
      const attemptId = (e?.details as { attemptId?: string } | undefined)?.attemptId;
      if (e?.code === "MOCK_EXAM_ACTIVE" && attemptId) return router.push(`/kabinet/imtihon-topshirish/${attemptId}`);
      if (e?.code === "MOCK_EXAM_SUBSCRIPTION_REQUIRED") requestSubscriptionGate("exam");
      setConfirm(false);
      setBusy(false);
      load();
    }
  }

  return (
    <div className="flex flex-col gap-6" data-testid="mock-exam-page">
      <header>
        <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold text-foreground sm:text-3xl">
          <BookOpenCheckIcon className="size-6 text-neon-orange" aria-hidden />
          {L.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{L.desc}</p>
      </header>

      {error && (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5" role="alert">
          <p className="text-sm text-foreground">{L.error}</p>
          <Button variant="secondary" size="sm" onClick={load}>
            {L.retry}
          </Button>
        </div>
      )}
      {!data && !error && <div className="skeleton-shimmer h-64 rounded-2xl" aria-hidden />}

      {data && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="exam-rules">
          <h2 id="exam-rules" className="font-display font-bold text-foreground">
            {L.rulesTitle}
          </h2>
          <ul className="mt-3 flex flex-col gap-2" data-testid="mock-exam-rules">
            {L.rules(data.settings).map((rule) => (
              <li key={rule} className="flex gap-2.5 text-sm text-foreground/90">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                {rule}
              </li>
            ))}
          </ul>

          <p className="mt-4 text-sm font-semibold text-foreground" data-testid="mock-exam-quota">
            {data.unlimited ? L.unlimited : outOfFree ? L.freeUsed : L.freeLeft(data.freeLeft ?? 0)}
          </p>
          {data.active && (
            <p className="mt-2 flex items-center gap-2 text-sm text-warning" data-testid="mock-exam-active">
              <TimerIcon className="size-4" aria-hidden />
              {L.activeNote(formatClock(Math.round(data.active.remainingMs / 1000)))}
            </p>
          )}
          {notEnough && !data.active && <p className="mt-2 text-sm text-muted-foreground">{L.notEnough(data.available, data.settings.questions)}</p>}

          {outOfFree && !data.active ? (
            // Bepul urinish tugagan — boshlab bo'lmaydi, shuning uchun to'g'ridan-to'g'ri tariflarga.
            <Link href="/kabinet/obuna" className={cn(buttonClasses(), "mt-5")} data-testid="mock-exam-buy">
              <CrownIcon className="size-4" aria-hidden />
              {t.kv2.nav.subscription}
            </Link>
          ) : (
            <Button className="mt-5" onClick={handleStartClick} disabled={notEnough && !data.active} data-testid="mock-exam-start">
              <PlayIcon className="size-4" aria-hidden />
              {data.active ? L.resume : L.start}
            </Button>
          )}
        </section>
      )}

      <Modal open={confirm} onOpenChange={(open) => !busy && setConfirm(open)} title={L.confirmTitle} description={L.confirmDesc} icon={<TimerIcon className="size-6" />}>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end" data-testid="mock-exam-confirm">
          <Button variant="secondary" onClick={() => setConfirm(false)} disabled={busy}>
            {L.cancel}
          </Button>
          <Button onClick={start} disabled={busy} data-testid="mock-exam-confirm-start">
            {busy ? L.starting : L.confirmStart}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

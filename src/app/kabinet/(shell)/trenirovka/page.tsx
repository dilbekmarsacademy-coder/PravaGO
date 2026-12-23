"use client";

// "Mavzu bo'yicha trenirovka": har bir kurs mavzusi testi alohida, kun tartibi
// qulflamaydi. Standart (videosiz tarif) — test videoga bog'lanmagan (backend ham
// shunday); kalit so'zlar bosqichini test sahifasi o'zi ko'rsatadi. Qaror —
// `trainingTopicState` (unlock.ts), backend baribir tekshiradi.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2Icon, InfoIcon, LockIcon, PlayCircleIcon, RotateCcwIcon, TargetIcon } from "lucide-react";
import { buttonClasses } from "@/components/shared/Button";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";
import { localize } from "@/lib/i18n/localized";
import { getDashboardData, type DashboardData } from "@/lib/api/course";
import { getTopicBestPercent, isTopicDone, trainingTopicState } from "@/lib/progress/unlock";
import { requestSubscriptionGate } from "@/lib/subscription-gate";
import { testHref, topicPageHref } from "@/data/curriculum";
import { useKabinet } from "@/components/kabinet/v2/KabinetContext";

export default function TrenirovkaPage() {
  const { t, locale } = useLocale();
  const { me, access } = useKabinet();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    getDashboardData()
      .then(setData)
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const progress = new Map(data?.topicProgress.map((p) => [p.topicId, p]) ?? []);
  const days = (data?.days ?? []).filter((d) => !d.isFinalExam).sort((a, b) => a.number - b.number);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">{t.kv2.training.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.kv2.training.desc}</p>
      </header>

      {access.tests && !access.videos && (
        <p className="flex items-start gap-2 rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-foreground" data-testid="training-video-free">
          <InfoIcon className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
          {t.kv2.training.videoFree}
        </p>
      )}

      {error && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-8 text-center" data-testid="training-error">
          <p className="text-sm text-muted-foreground">{t.kabinet.loadError.desc}</p>
          <button type="button" onClick={load} className={buttonClasses({ variant: "secondary", size: "sm" })}>
            <RotateCcwIcon className="size-4" aria-hidden />
            {t.kabinet.loadError.retry}
          </button>
        </div>
      )}

      {!data && !error && (
        <div className="flex flex-col gap-3" aria-hidden>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer h-16 rounded-2xl" />
          ))}
        </div>
      )}

      {days.map((day) => {
        const topics = day.topicIds
          .map((id) => data?.topics.find((topic) => topic.id === id))
          .filter((topic): topic is NonNullable<typeof topic> => Boolean(topic?.testSlug));
        if (topics.length === 0) return null;
        return (
          <section key={day.id} aria-label={t.kv2.training.day(day.number)}>
            <h2 className="mb-2 font-mono text-xs font-semibold tracking-[0.18em] text-gold uppercase">{t.kv2.training.day(day.number)}</h2>
            <ul className="flex flex-col gap-2" data-testid="training-list">
              {topics.map((topic) => {
                const p = progress.get(topic.id);
                const state = trainingTopicState(topic, p, access, Boolean(me?.unlockAll));
                const done = isTopicDone(topic, p);
                const best = getTopicBestPercent(p);
                const className = cn(
                  "flex w-full items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  done ? "border-success/40" : "border-border",
                  state === "locked" ? "hover:border-gold/50" : "hover:border-neon-orange/50",
                );
                const body = (
                  <>
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", done ? "bg-success/15 text-success" : "bg-neon-orange/15 text-neon-orange")}>
                      {done ? <CheckCircle2Icon className="size-4.5" aria-hidden /> : <TargetIcon className="size-4.5" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">{localize(topic.title, locale)}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {state === "needsVideo" ? t.kv2.training.needsVideo : best !== null ? t.kv2.tickets.best(best) : t.kv2.training.start}
                      </span>
                    </span>
                    {state === "locked" && <LockIcon className="size-4 shrink-0 text-gold" aria-label={t.kv2.home.locked} />}
                    {state === "needsVideo" && <PlayCircleIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                  </>
                );
                return (
                  <li key={topic.id}>
                    {state === "locked" ? (
                      <button type="button" className={className} onClick={() => requestSubscriptionGate("subscription")} data-testid="training-topic" data-state={state}>
                        {body}
                      </button>
                    ) : (
                      <Link href={state === "open" ? testHref(topic.testSlug!) : topicPageHref(topic)} className={className} data-testid="training-topic" data-state={state}>
                        {body}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

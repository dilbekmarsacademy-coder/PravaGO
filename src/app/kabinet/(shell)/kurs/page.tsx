"use client";

import { useEffect, useState } from "react";
import { LockIcon, RotateCcwIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react";
import { useRegistration } from "@/lib/registration-store";
import { getDashboardData, type DashboardData } from "@/lib/api/course";
import { useLocale } from "@/lib/i18n/useLocale";
import { requestSubscriptionGate } from "@/lib/subscription-gate";
import { useKabinet } from "@/components/kabinet/v2/KabinetContext";
import { buildCourseState } from "@/lib/progress/unlock";
import type { ExamStatus } from "@/components/home/types";
import OverallProgress from "@/components/kabinet/OverallProgress";
import CourseMap from "@/components/kabinet/CourseMap";
import RandomTestBlock from "@/components/kabinet/RandomTestBlock";
import NewTestsBlock from "@/components/kabinet/NewTestsBlock";
import MyInsightBlock from "@/components/kabinet/MyInsightBlock";
import SavedCard from "@/components/kabinet/SavedCard";
import { Card } from "@/components/shared/Card";
import { buttonClasses } from "@/components/shared/Button";

type DataState = "loading" | "error" | "ready";

export default function KursPage() {
  const { me, access } = useKabinet();
  const registration = useRegistration();
  const [dataState, setDataState] = useState<DataState>("loading");
  const [data, setData] = useState<DashboardData | null>(null);
  const { t } = useLocale();
  // Huquq qobiqdagi GET /me dan (backend baribir tekshiradi).
  const unlockAll = Boolean(me?.unlockAll);
  const withoutVideo = access.tests && !access.videos;
  const videosUnlocked = Boolean(me?.videosUnlocked);

  async function loadData() {
    try {
      const result = await getDashboardData();
      setData(result);
      setDataState("ready");
    } catch {
      setDataState("error");
    }
  }

  useEffect(() => {
    // Mount vaqtida bir martalik so'rov — natija `await`dan so'ng setState qilinadi.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, []);

  function handleRetry() {
    setDataState("loading");
    loadData();
  }

  const examStatus: ExamStatus = me?.profile?.examStatus ?? registration?.examStatus ?? "first-time";

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">{t.kv2.nav.course}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.kv2.home.courseDesc}</p>
      </header>

      {/* Obunasiz: kurs xaritasi ko'rinadi, mavzular bosilganda backend 403 → "obuna kerak" oynasi. */}
      {!access.tests && (
        <button
          type="button"
          onClick={() => requestSubscriptionGate("subscription")}
          className="flex items-center gap-3 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-left text-sm text-foreground transition-colors hover:border-gold"
          data-testid="course-locked-banner"
        >
          <LockIcon className="size-4 shrink-0 text-gold" aria-hidden />
          <span className="flex-1">{t.kv2.gate.title}</span>
          <span className="font-semibold text-gold">{t.kv2.gate.toTariffs}</span>
        </button>
      )}

      {dataState === "loading" && <DashboardSkeleton />}

      {dataState === "error" && (
        <Card className="flex flex-col items-center gap-4 p-10 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-danger/15 text-danger">
            <TriangleAlertIcon className="size-6" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-foreground">{t.kabinet.loadError.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t.kabinet.loadError.desc}</p>
          </div>
          <button type="button" onClick={handleRetry} className={buttonClasses({ variant: "primary", size: "md", className: "mt-2" })}>
            <RotateCcwIcon className="size-4" />
            {t.kabinet.loadError.retry}
          </button>
        </Card>
      )}

      {dataState === "ready" && data && (
        <DashboardContent data={data} examStatus={examStatus} unlockAll={unlockAll} withoutVideo={withoutVideo} videosUnlocked={videosUnlocked} />
      )}
    </div>
  );
}

function DashboardContent({
  data,
  examStatus,
  unlockAll,
  withoutVideo,
  videosUnlocked,
}: {
  data: DashboardData;
  examStatus: ExamStatus;
  unlockAll: boolean;
  withoutVideo: boolean;
  videosUnlocked: boolean;
}) {
  const { t } = useLocale();
  const courseState = buildCourseState(data.days, data.topics, data.topicProgress, data.examProgress, { unlockAll, withoutVideo, videosUnlocked });

  return (
    <div className="flex flex-col gap-6">
      {courseState.allRegularDaysCompleted ? (
        <Card className="relative overflow-hidden p-6 text-center sm:p-8">
          <div
            className="pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-success/20 blur-[80px]"
            aria-hidden="true"
          />
          <span className="glow-orange mx-auto flex size-14 items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-2 text-brand-foreground">
            <SparklesIcon className="size-6" />
          </span>
          <h2 className="mt-4 font-display text-xl font-bold text-foreground sm:text-2xl">
            {t.kabinet.ready.title}
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
            {t.kabinet.ready.desc}
          </p>
        </Card>
      ) : null}

      <NewTestsBlock />

      <OverallProgress days={courseState.days} />

      <MyInsightBlock />

      <SavedCard />

      <CourseMap
        courseState={courseState}
        examStatus={examStatus}
        examAttemptsUsed={data.examProgress.attempts.length}
        examMaxAttempts={data.examProgress.maxAttempts}
      />

      <RandomTestBlock />

    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <div className="skeleton-shimmer h-40 rounded-2xl" />
      <div className="skeleton-shimmer h-32 rounded-2xl" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton-shimmer h-16 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

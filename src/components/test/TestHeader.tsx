"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftIcon, FlagIcon } from "lucide-react";
import { AppHeader } from "@/components/shared/AppHeader";
import { buttonClasses } from "@/components/shared/Button";
import { HeaderMenu } from "@/components/shared/HeaderMenu";
import LanguageSwitcher from "@/components/shared/LanguageSwitcher";
import ThemeToggle from "@/components/shared/ThemeToggle";
import { useLocale } from "@/lib/i18n/useLocale";
import type { TimeUrgency } from "@/lib/test/timer";
import { TimerRing } from "./TimerRing";

interface TestHeaderProps {
  testLabel: string | null;
  title: string | null;
  /** Orqaga tugmasi manzili (sukut bo'yicha kabinet). */
  backHref?: string;
  remainingSec: number;
  limitSec: number;
  urgency: TimeUrgency;
  canFinish: boolean;
  /** Test tugagach taymer yashiriladi. */
  showTimer: boolean;
  onFinish: () => void;
  /** Taymer yonidagi qo'shimcha ko'rsatkich (masalan imtihonda "Xatolar: 1 / 3"). */
  extra?: ReactNode;
}

export function TestHeader({
  testLabel,
  title,
  backHref = "/kabinet/kurs",
  remainingSec,
  limitSec,
  urgency,
  canFinish,
  showTimer,
  onFinish,
  extra,
}: TestHeaderProps) {
  const { t } = useLocale();

  return (
    <AppHeader width="wide">
      <Link
        href={backHref}
        aria-label={t.kabinet.backToKabinet}
        title={t.kabinet.backToKabinet}
        className={buttonClasses({ variant: "secondary", size: "icon", className: "size-11 md:size-10" })}
      >
        <ArrowLeftIcon className="size-4.5" />
      </Link>

      {title && (
        <nav aria-label={t.kabinet.backToKabinet} className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
          {testLabel && (
            <span className="shrink-0 font-mono text-xs font-semibold tracking-wide text-brand uppercase">
              {testLabel}
            </span>
          )}
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <h1 className="truncate text-sm font-semibold text-foreground">{title}</h1>
        </nav>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-2">
        {extra}
        {showTimer && (
          <TimerRing remainingSec={remainingSec} limitSec={limitSec} urgency={urgency} className="md:h-10" />
        )}
        <div className="hidden items-center gap-2 md:flex">
          <LanguageSwitcher />
          <ThemeToggle className="size-10" />
          <button
            type="button"
            onClick={onFinish}
            disabled={!canFinish}
            className={buttonClasses({ variant: "secondary", size: "sm", className: "h-10" })}
          >
            <FlagIcon className="size-4" />
            {t.testSession.finishShort}
          </button>
        </div>
        {/* Telefonda "Yakunlash" menyuda yashirinmasin — 3 nuqta yonida alohida tugma. */}
        {canFinish && (
          <button
            type="button"
            onClick={onFinish}
            className={buttonClasses({ variant: "secondary", size: "sm", className: "h-11 px-3 md:hidden" })}
            data-testid="finish-mobile"
          >
            {/* Tor telefonda (360 px) belgi yashiriladi — hammasi bir qatorga sig'ishi uchun. */}
            <FlagIcon className="hidden size-4 text-brand min-[400px]:block" />
            {t.testSession.finishShort}
          </button>
        )}
        <HeaderMenu label={t.testSession.moreActions} className="md:hidden" />
      </div>
    </AppHeader>
  );
}

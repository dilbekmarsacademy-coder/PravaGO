"use client";

import { LockIcon } from "lucide-react";
import { Card } from "@/components/shared/Card";
import { buttonClasses } from "@/components/shared/Button";
import { useLocale } from "@/lib/i18n/useLocale";

/** Markaz o'quvchisi, lekin admin kursga kirishni o'chirgan (to'lov sahifasi unga tegishli emas). */
export default function CenterBlocked({ onLogout }: { onLogout: () => void }) {
  const { t } = useLocale();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <Card className="flex w-full max-w-md flex-col items-center gap-4 p-8 text-center" data-testid="center-access-disabled">
        <span className="flex size-14 items-center justify-center rounded-full bg-warning/15 text-warning">
          <LockIcon className="size-6" />
        </span>
        <div>
          <h1 className="font-display text-lg font-bold text-foreground">{t.centerLogin.accessDisabled.title}</h1>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.centerLogin.accessDisabled.desc}</p>
        </div>
        <button type="button" onClick={onLogout} className={buttonClasses({ variant: "secondary", size: "md" })}>
          {t.kabinet.header.logout}
        </button>
      </Card>
    </main>
  );
}

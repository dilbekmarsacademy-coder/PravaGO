"use client";

import { useEffect, useMemo, useState } from "react";
import { LockIcon } from "lucide-react";
import { formatCountdown, serverOffsetMs } from "@/lib/final-exam/window";

/**
 * Imtihon yopiq (dushanba 22:00 — shanba 01:00): ochilishgacha sanoq. Vaqt server
 * soati bo'yicha (serverNow farqi). Sanoq tugagach — `onOpen` (sahifa qayta yuklaydi).
 */
export function ExamClosedNotice({ opensAt, serverNow, onOpen }: { opensAt: string | null; serverNow?: string; onOpen: () => void }) {
  const offset = useMemo(() => serverOffsetMs(serverNow), [serverNow]);
  const target = opensAt ? Date.parse(opensAt) : NaN;
  const [left, setLeft] = useState(() => target - (Date.now() + offset));

  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const id = window.setInterval(() => {
      const ms = target - (Date.now() + offset);
      setLeft(ms);
      if (ms <= 0) {
        window.clearInterval(id);
        onOpen();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [target, offset, onOpen]);

  return (
    <div className="mt-4 rounded-xl border border-border bg-background/50 px-4 py-3" role="status" data-testid="exam-closed">
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <LockIcon className="size-4 shrink-0 text-brand" />
        Imtihon shanba 01:00 da ochiladi
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Yakuniy imtihon har hafta shanba 01:00 dan dushanba 22:00 gacha ochiq bo&apos;ladi.
      </p>
      {Number.isFinite(target) && (
        <p className="mt-2 font-mono text-lg font-bold text-foreground tabular-nums" data-testid="exam-closed-countdown">
          {formatCountdown(left)}
        </p>
      )}
    </div>
  );
}

"use client";

// Texnik tanaffus ekrani: "Sayt hozircha ish faoliyatida emas". Ikki joyda:
// /texnik-tanaffus sahifasi (proxy barcha sahifalarni shu yerga rewrite qiladi)
// va ochiq turgan sahifada backend 503 SITE_MAINTENANCE qaytarganda — SiteClosedGate.

import { useCallback, useState } from "react";
import { RotateCcwIcon, SendIcon, WrenchIcon } from "lucide-react";
import { ADMIN_TELEGRAM_URL } from "@/config/business";
import { clearSiteMaintenance, detectSiteMaintenance } from "@/lib/api/site-closed";
import { useLocale } from "@/lib/i18n/useLocale";
import { Button, buttonClasses } from "@/components/shared/Button";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

/** Backend hali tanaffusdami: true — ha; false — ishlayapti yoki aniqlab bo'lmadi. Sessiya yaratilmaydi. */
export async function probeMaintenance(): Promise<boolean> {
  if (!API_BASE_URL) return false;
  try {
    const res = await fetch(`${API_BASE_URL}/auth/check`, { cache: "no-store" });
    return await detectSiteMaintenance(res);
  } catch {
    return false;
  }
}

export function MaintenanceView({ overlay = false }: { overlay?: boolean }) {
  const { t } = useLocale();
  const [checking, setChecking] = useState(false);
  const [still, setStill] = useState(false);

  const recheck = useCallback(async () => {
    setChecking(true);
    setStill(false);
    const closed = await probeMaintenance();
    setChecking(false);
    if (closed) {
      setStill(true);
      return;
    }
    clearSiteMaintenance();
    // Proxy ham ochilgan bo'lsa — foydalanuvchi turgan sahifa toza holatda yuklanadi.
    window.location.reload();
  }, []);

  return (
    <div
      role={overlay ? "alertdialog" : "main"}
      aria-modal={overlay ? "true" : undefined}
      aria-labelledby="site-maintenance-title"
      aria-describedby="site-maintenance-desc"
      data-testid="site-maintenance"
      className={
        overlay
          ? "fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-background px-4 py-10"
          : "flex min-h-dvh items-center justify-center bg-background px-4 py-10"
      }
    >
      <div className="flex w-full max-w-md flex-col items-center gap-5 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-primary/15 text-primary">
          <WrenchIcon className="size-7" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-2">
          <h1 id="site-maintenance-title" className="font-display text-2xl font-bold text-balance text-foreground">
            {t.maintenance.title}
          </h1>
          <p id="site-maintenance-desc" className="text-base text-muted-foreground">
            {t.maintenance.desc}
          </p>
        </div>
        <a
          href={ADMIN_TELEGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClasses({ variant: "primary", size: "lg", className: "w-full sm:w-auto" })}
        >
          <SendIcon className="size-4.5" aria-hidden="true" />
          {t.maintenance.contact}
        </a>
        <Button variant="ghost" size="sm" onClick={recheck} disabled={checking}>
          <RotateCcwIcon className={checking ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
          {t.maintenance.recheck}
        </Button>
        {still && (
          <p role="status" className="text-xs text-muted-foreground">
            {t.maintenance.stillClosed}
          </p>
        )}
      </div>
    </div>
  );
}

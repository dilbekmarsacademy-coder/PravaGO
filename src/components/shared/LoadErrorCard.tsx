"use client";

// Sahifa ma'lumoti yuklanmaganda: obuna yo'q bo'lsa (403 PAYMENT_REQUIRED) — tariflarga
// yo'naltirish, boshqa xatoda — "qayta urinish". Obunasizga "internetni tekshiring" deyilmaydi.

import Link from "next/link";
import { CrownIcon, RotateCcwIcon } from "lucide-react";
import { ApiError } from "@/lib/api/session";
import { useLocale } from "@/lib/i18n/useLocale";
import { Button, buttonClasses } from "@/components/shared/Button";
import { Card } from "@/components/shared/Card";

export type LoadError = "subscription" | "other";

export function toLoadError(err: unknown): LoadError {
  return err instanceof ApiError && err.status === 403 && err.code === "PAYMENT_REQUIRED" ? "subscription" : "other";
}

export function LoadErrorCard({ error, message, onRetry }: { error: LoadError; message: string; onRetry: () => void }) {
  const { t } = useLocale();
  const subscription = error === "subscription";
  return (
    <Card role="alert" className="flex flex-col items-center gap-4 p-8 text-center" data-testid="load-error" data-kind={error}>
      <p className="text-sm text-foreground">{subscription ? t.kv2.gate.title : message}</p>
      {subscription ? (
        <Link href="/kabinet/obuna" className={buttonClasses()}>
          <CrownIcon className="size-4" aria-hidden />
          {t.kv2.nav.subscription}
        </Link>
      ) : (
        <Button variant="secondary" onClick={onRetry}>
          <RotateCcwIcon className="size-4" />
          Qayta urinish
        </Button>
      )}
    </Card>
  );
}

"use client";

// "Yordam" — markaz o'quvchisi uchun "Obuna sotib olish" o'rnida: adminga yozish va
// savol-javob guruhi. Markaz o'quvchisiga onlayn to'lov kerak emas (backend: 409 CENTER_ACCOUNT).

import { LifeBuoyIcon } from "lucide-react";
import { useLocale } from "@/lib/i18n/useLocale";
import { SupportCards } from "@/components/kabinet/v2/SupportCards";
import { QA_GROUP_URL } from "@/config/business";

export default function YordamPage() {
  const { t } = useLocale();
  return (
    <div className="flex flex-col gap-6" data-testid="help-page">
      <header>
        <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold text-foreground sm:text-3xl">
          <LifeBuoyIcon className="size-6 text-neon-orange" aria-hidden />
          {t.kv2.help.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{QA_GROUP_URL ? t.kv2.help.desc : t.kv2.help.descNoGroup}</p>
      </header>
      <SupportCards />
    </div>
  );
}

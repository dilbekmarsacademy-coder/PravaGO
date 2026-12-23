"use client";

// "Taklif va murojaat" (admin Telegrami) va "Savol-javob guruhi" kartalari —
// "Obuna" va markaz o'quvchisining "Yordam" sahifasida bir xil.

import Link from "next/link";
import { MessageSquareIcon, PhoneIcon } from "lucide-react";
import { useLocale } from "@/lib/i18n/useLocale";
import { ADMIN_TELEGRAM_URL, QA_GROUP_URL } from "@/config/business";
import { TelegramIcon } from "@/components/shared/TelegramIcon";
import { buttonClasses } from "@/components/shared/Button";

export function SupportCards() {
  const { t } = useLocale();
  return (
    <section className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5" data-testid="support-card">
          <div className="flex items-center gap-2">
            <MessageSquareIcon className="size-5 text-neon-orange" aria-hidden />
            <h2 className="font-display font-bold text-foreground">{t.kv2.subscription.support}</h2>
          </div>
          <p className="text-sm text-muted-foreground">{t.kv2.subscription.supportDesc}</p>
          <a href={ADMIN_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", size: "md", className: "self-start" })} data-testid="support-admin">
            <TelegramIcon className="size-4" />
            {t.kv2.subscription.supportCta}
            <span className="sr-only">{t.auth.opensInNewTab}</span>
          </a>
        </div>
        {QA_GROUP_URL && (
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5" data-testid="qa-card">
            <div className="flex items-center gap-2">
              <TelegramIcon className="size-5 text-[#229ED9]" />
              <h2 className="font-display font-bold text-foreground">{t.kv2.subscription.qa}</h2>
            </div>
            <p className="text-sm text-muted-foreground">{t.kv2.subscription.qaDesc}</p>
            <a href={QA_GROUP_URL} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", size: "md", className: "self-start" })}>
              <TelegramIcon className="size-4" />
              {t.kv2.subscription.qaCta}
              <span className="sr-only">{t.auth.opensInNewTab}</span>
            </a>
          </div>
        )}
      {/* Guruh havolasi sozlanmagan bo'lsa — aloqa sahifasi: bo'lim bo'sh ko'rinmaydi, guruh tilga olinmaydi. */}
      {!QA_GROUP_URL && (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5" data-testid="contact-card">
          <div className="flex items-center gap-2">
            <PhoneIcon className="size-5 text-neon-orange" aria-hidden />
            <h2 className="font-display font-bold text-foreground">{t.kv2.help.contact}</h2>
          </div>
          <p className="text-sm text-muted-foreground">{t.kv2.help.contactDesc}</p>
          <Link href="/aloqa" className={buttonClasses({ variant: "secondary", size: "md", className: "self-start" })}>
            {t.kv2.help.contactCta}
          </Link>
        </div>
      )}
    </section>
  );
}

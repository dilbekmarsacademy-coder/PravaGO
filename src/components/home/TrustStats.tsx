"use client";

import { FlagIcon, TargetIcon, TrophyIcon, ZapIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatNumber } from "@/lib/i18n/localized";
import { useContentCounts } from "@/components/shared/ContentCounts";
import { useReveal } from "./useReveal";

const ICONS = [FlagIcon, TargetIcon, ZapIcon, TrophyIcon];
const GLOWS = [
  "group-hover:shadow-[0_0_30px_-8px_rgba(255,94,0,0.5)] group-hover:border-neon-orange/40",
  "group-hover:shadow-[0_0_30px_-8px_color-mix(in_srgb,var(--gold)_50%,transparent)] group-hover:border-gold/40",
  "group-hover:shadow-[0_0_30px_-8px_rgba(255,94,0,0.5)] group-hover:border-neon-orange/40",
  "group-hover:shadow-[0_0_30px_-8px_color-mix(in_srgb,var(--gold)_50%,transparent)] group-hover:border-gold/40",
];

export default function TrustStats() {
  const { ref, visible } = useReveal<HTMLDivElement>();
  const { t, locale } = useLocale();
  const counts = useContentCounts();
  // Bilet va savol soni — faqat haqiqiy chiqarilgan sonlar; olinmasa bu kartalar ko'rsatilmaydi.
  const stats = [
    ...(counts
      ? [
          { value: formatNumber(counts.tickets, locale), ...t.trustStats.tickets },
          { value: formatNumber(counts.ticketQuestions, locale), ...t.trustStats.questions },
        ]
      : []),
    ...t.trustStats.items,
  ];

  return (
    <section
      id="afzalliklar"
      className="relative scroll-mt-20 border-y border-border px-5 py-14 sm:px-8"
    >
      <div
        ref={ref}
        className={cn(
          "reveal mx-auto grid max-w-5xl grid-cols-2 gap-4", stats.length > 2 ? "md:grid-cols-4" : "md:max-w-2xl",
          visible && "reveal-visible",
        )}
      >
        {stats.map((stat, i) => {
          const Icon = ICONS[(i + 4 - stats.length) % 4];
          return (
            <div
              key={stat.unit + i}
              className={cn(
                "glass group flex flex-col gap-3 rounded-2xl px-5 py-6 transition-all duration-300",
                GLOWS[(i + 4 - stats.length) % 4],
              )}
            >
              <span className="flex size-9 items-center justify-center rounded-full bg-foreground/5 text-neon-orange">
                <Icon className="size-4.5" />
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-3xl">
                  {stat.value}
                </span>
                <span className="font-mono text-xs font-semibold tracking-widest text-foreground/80 uppercase">
                  {stat.unit}
                </span>
              </div>
              <span className="text-xs leading-snug text-muted-foreground">{stat.desc}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

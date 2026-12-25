"use client";

// v2 kabinet bosh ekrani: savol-javob guruhi, obuna, ilovalar, hisoblagichlar va
// "Mavzu bo'yicha bilimimni sinash". Obunasizga pullik bo'limlar qulf bilan
// ko'rinadi — bosilsa "obuna kerak" oynasi (haqiqiy himoya backendda).

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  BookOpenCheckIcon,
  ArrowRightIcon,
  CrownIcon,
  DicesIcon,
  GraduationCapIcon,
  HeartIcon,
  LaptopIcon,
  LayersIcon,
  LifeBuoyIcon,
  LockIcon,
  MonitorIcon,
  PlayIcon,
  SmartphoneIcon,
  TargetIcon,
  TerminalIcon,
  XCircleIcon,
  DatabaseIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatNumber } from "@/lib/i18n/localized";
import { getKabinetSummary, type KabinetSummary } from "@/lib/api/kabinet";
import { requestSubscriptionGate } from "@/lib/subscription-gate";
import { QA_GROUP_URL } from "@/config/business";
import { showToast } from "@/components/shared/Toast";
import { TelegramIcon } from "@/components/shared/TelegramIcon";
import { useKabinet } from "@/components/kabinet/v2/KabinetContext";
import WhatsNew from "@/components/kabinet/v2/whats-new/WhatsNew";

const APPS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "google-play", label: "Google Play", icon: PlayIcon },
  { id: "app-store", label: "App Store", icon: SmartphoneIcon },
  { id: "windows", label: "Windows", icon: MonitorIcon },
  { id: "macos", label: "macOS", icon: LaptopIcon },
  { id: "linux", label: "Linux", icon: TerminalIcon },
];

export default function KabinetHome() {
  const { t, locale } = useLocale();
  const { me, firstName, access } = useKabinet();
  const [rise, setRise] = useState(false);
  const helloRef = useRef<HTMLHeadingElement>(null);
  const [summary, setSummary] = useState<KabinetSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    getKabinetSummary()
      .then((next) => !cancelled && setSummary(next))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // "Sayt yangilandi" oynasidan keyingi kartalar animatsiyasi — tugagach klass olib tashlanadi.
  useEffect(() => {
    if (!rise) return;
    const timer = setTimeout(() => setRise(false), 1400);
    return () => clearTimeout(timer);
  }, [rise]);

  const count = (n: number | undefined) => (n === undefined ? "—" : formatNumber(n, locale));

  return (
    <div className={cn("flex flex-col gap-8", rise && "wn-rise")}>
      <header className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-neon-orange/15 via-card to-gold/10 p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-neon-orange/20 blur-[90px]" aria-hidden />
        <p className="font-mono text-[0.7rem] font-semibold tracking-[0.2em] text-gold uppercase" data-testid="home-tier">{t.kv2.tier[access.tier]}</p>
        <h1 ref={helloRef} tabIndex={-1} className="mt-2 font-display text-2xl font-bold text-foreground outline-none sm:text-3xl" data-testid="home-hello">
          {t.kv2.home.hello(firstName || "")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.kv2.home.subtitle}</p>

        <dl className="mt-6 grid grid-cols-3 gap-2 sm:gap-4" data-testid="home-counters">
          <Counter icon={HeartIcon} label={t.kv2.home.counters.saved} value={count(summary?.savedCount)} testId="counter-saved" />
          <Counter icon={XCircleIcon} label={t.kv2.home.counters.mistakes} value={count(summary?.mistakesCount)} testId="counter-mistakes" />
          <Counter icon={DatabaseIcon} label={t.kv2.home.counters.total} value={count(summary?.totalQuestions)} testId="counter-total" />
        </dl>
      </header>

      <section aria-labelledby="test-section">
        <h2 id="test-section" className="font-display text-lg font-bold text-foreground sm:text-xl">{t.kv2.home.testSection}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2" data-wn-tiles>
          <Tile href="/kabinet/trenirovka" icon={TargetIcon} title={t.kv2.home.training} desc={t.kv2.home.trainingDesc} locked={!access.tests} testId="tile-training" />
          <Tile href="/kabinet/random" icon={DicesIcon} title={t.kv2.home.random} desc={t.kv2.home.randomDesc} locked={!access.tests} testId="tile-random" />
          <Tile href="/kabinet/biletlar" icon={LayersIcon} title={t.kv2.home.tickets} desc={t.kv2.home.ticketsDesc} testId="tile-tickets" />
          <Tile href="/kabinet/saqlanganlar" icon={HeartIcon} title={t.kv2.home.saved} desc={t.kv2.home.savedDesc} testId="tile-saved" />
          <Tile href="/kabinet/imtihon-topshirish" icon={BookOpenCheckIcon} title={t.kv2.mockExam.title} desc={t.kv2.mockExam.desc} testId="tile-mock-exam" />
          <Tile href="/kabinet/xatolar" icon={XCircleIcon} title={t.kv2.mistakes.title} desc={t.kv2.mistakes.desc} testId="tile-mistakes" />
        </div>
      </section>

      <CourseCard locked={!access.tests} />

      <section className="grid gap-3 md:grid-cols-2">
        {QA_GROUP_URL && (
          <ActionCard
            href={QA_GROUP_URL}
            external
            icon={<TelegramIcon className="size-5" />}
            title={t.kv2.home.qaGroup}
            desc={t.kv2.home.qaGroupDesc}
            testId="home-qa-group"
          />
        )}
        {access.tier === "center" ? (
          <ActionCard href="/kabinet/yordam" icon={<LifeBuoyIcon className="size-5" aria-hidden />} title={t.kv2.home.help} desc={QA_GROUP_URL ? t.kv2.home.helpDesc : t.kv2.home.helpDescNoGroup} testId="home-help" accent />
        ) : (
          <ActionCard href="/kabinet/obuna" icon={<CrownIcon className="size-5" aria-hidden />} title={access.tier === "premium" || access.tier === "mentor" ? t.kv2.nav.mySubscription : t.kv2.home.buy} desc={t.kv2.home.buyDesc} testId="home-buy" accent />
        )}
      </section>

      <section aria-labelledby="apps-section" className="rounded-2xl border border-border bg-card p-5">
        <h2 id="apps-section" className="font-display font-bold text-foreground">{t.kv2.home.apps}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{t.kv2.home.appsDesc}</p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {APPS.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => showToast({ tone: "info", message: `${app.label}: ${t.kv2.home.notLaunched}` })}
              className="flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-gold/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              data-testid={`app-${app.id}`}
            >
              <app.icon className="size-4 text-gold" aria-hidden />
              {app.label}
            </button>
          ))}
        </div>
      </section>

      <WhatsNew me={me} onReveal={() => setRise(true)} focusTarget={() => helloRef.current} />
    </div>
  );
}

function Counter({ icon: Icon, label, value, testId }: { icon: LucideIcon; label: string; value: string; testId: string }) {
  return (
    <div className="rounded-2xl border border-border bg-background/60 p-3 sm:p-4">
      <Icon className="size-4 text-neon-orange" aria-hidden />
      <dd className="mt-2 font-mono text-xl font-bold text-foreground tabular-nums sm:text-2xl" data-testid={testId}>{value}</dd>
      <dt className="mt-0.5 text-[0.7rem] leading-tight text-muted-foreground sm:text-xs">{label}</dt>
    </div>
  );
}

function Tile({ href, icon: Icon, title, desc, locked = false, testId }: { href: string; icon: LucideIcon; title: string; desc: string; locked?: boolean; testId: string }) {
  const { t } = useLocale();
  const className = cn(
    "group relative flex w-full items-center gap-4 rounded-2xl border bg-card p-4 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:p-5",
    locked ? "border-border hover:border-gold/50" : "border-border hover:border-neon-orange/50",
  );
  const body: ReactNode = (
    <>
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", locked ? "bg-muted text-muted-foreground" : "bg-neon-orange/15 text-neon-orange")}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{desc}</span>
      </span>
      {locked ? (
        <span className="flex shrink-0 items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-xs font-semibold text-gold">
          <LockIcon className="size-3" aria-hidden />
          {t.kv2.home.locked}
        </span>
      ) : (
        <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground group-hover:text-neon-orange" aria-hidden />
      )}
    </>
  );
  return locked ? (
    <button type="button" className={className} onClick={() => requestSubscriptionGate("subscription")} data-testid={testId} data-locked="true">
      {body}
    </button>
  ) : (
    <Link href={href} className={className} data-testid={testId}>
      {body}
    </Link>
  );
}

function ActionCard({ href, external = false, icon, title, desc, testId, accent = false }: { href: string; external?: boolean; icon: ReactNode; title: string; desc: string; testId: string; accent?: boolean }) {
  const { t } = useLocale();
  const className = cn(
    "flex items-center gap-4 rounded-2xl border p-5 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
    accent ? "border-gold/40 bg-gradient-to-br from-gold/15 to-neon-orange/10 hover:border-gold" : "border-border bg-card hover:border-neon-orange/50",
  );
  const body = (
    <>
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", accent ? "bg-gold/20 text-gold" : "bg-[#229ED9]/15 text-[#229ED9]")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{desc}</span>
      </span>
      <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} data-testid={testId}>
      {body}
      <span className="sr-only">{t.auth.opensInNewTab}</span>
    </a>
  ) : (
    <Link href={href} className={className} data-testid={testId}>
      {body}
    </Link>
  );
}

/** "7 kunlik kurs": obunasizga qulf bilan — bosilsa "obuna kerak" oynasi. */
function CourseCard({ locked }: { locked: boolean }) {
  const { t } = useLocale();
  const className = cn(
    "group flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
    locked ? "hover:border-gold/50" : "hover:border-neon-orange/50",
  );
  const body = (
    <>
      <span
        className={cn(
          "flex size-12 shrink-0 items-center justify-center rounded-2xl",
          locked ? "bg-muted text-muted-foreground" : "bg-gradient-to-br from-neon-orange to-gold text-on-orange",
        )}
      >
        <GraduationCapIcon className="size-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display font-bold text-foreground">{t.kv2.home.course}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{t.kv2.home.courseDesc}</span>
      </span>
      {locked ? (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-xs font-semibold text-gold">
          <LockIcon className="size-3" aria-hidden />
          {t.kv2.home.locked}
        </span>
      ) : (
        <ArrowRightIcon className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-neon-orange motion-reduce:transition-none" aria-hidden />
      )}
    </>
  );
  return locked ? (
    <button type="button" className={className} onClick={() => requestSubscriptionGate("subscription")} data-testid="home-course" data-locked="true">
      {body}
    </button>
  ) : (
    <Link href="/kabinet/kurs" className={className} data-testid="home-course">
      {body}
    </Link>
  );
}

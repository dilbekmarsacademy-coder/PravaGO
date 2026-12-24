"use client";

// "Qoidalar va belgilar": 3 tab — Yo'l harakati qoidalari, Yo'l belgilari, Jarimalar.
// Matn faqat lex.uz dan (backend /reference); har tabda manba havolasi va tahrir sanasi.
// Tanlangan tilda rasmiy matn bo'lmasa — rasmiy (o'zbek) matn va "bu til hali yo'q" belgisi.

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, ScrollTextIcon, SearchIcon } from "lucide-react";
import {
  getFines,
  getReferenceMeta,
  getRules,
  getSigns,
  signImageUrl, signSheetUrl,
  type FinesData,
  type RefMeta,
  type RefSource,
  type RefText,
  type RulesData,
  type SignsData,
} from "@/lib/api/reference";
import { STAGING } from "@/config/features";
import type { Locale } from "@/lib/i18n/dictionary";
import type { ReferenceTexts } from "@/lib/i18n/locales/reference";
import { formatNumber } from "@/lib/i18n/localized";
import { useLocale } from "@/lib/i18n/useLocale";
import { bhmToSum, localeLang, matches, pickText } from "@/lib/reference/pick";
import { cn } from "@/lib/utils";
import { Button } from "@/components/shared/Button";

type Tab = "rules" | "signs" | "fines";
const TABS: Tab[] = ["rules", "signs", "fines"];

function useData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const run = useCallback(() => {
    setError(false);
    load().then(setData).catch(() => setError(true));
  }, [load]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    run();
  }, [run]);
  return { data, error, retry: run };
}

/** Rasmiy matn + kerak bo'lsa "bu til hali yo'q" belgisi. */
function Official({ text, locale, L, className, as: As = "p" }: { text: RefText | undefined; locale: Locale; L: ReferenceTexts; className?: string; as?: "p" | "span" | "h2" | "h3" }) {
  const { text: value, fallback } = pickText(text, locale);
  return (
    <As className={cn("whitespace-pre-line", className)} lang={fallback ? "uz-Cyrl" : undefined}>
      {value}
      {fallback && (
        <span className="ml-2 inline-block rounded-full border border-border px-2 py-0.5 align-middle text-[0.65rem] font-medium text-muted-foreground" title={L.langMissing} data-testid="ref-lang-missing">
          {L.langMissing}
        </span>
      )}
    </As>
  );
}

function SourceLine({ source, locale, L, extra }: { source: RefSource; locale: Locale; L: ReferenceTexts; extra?: React.ReactNode }) {
  const lang = localeLang(locale);
  const edition = source.editionDate?.[lang] ?? source.editionDate?.cyrl ?? null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border bg-card/60 px-3 py-2 text-xs text-muted-foreground" data-testid="ref-source">
      <a href={source.urls[lang] ?? source.urls.cyrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-2 hover:underline">
        {L.source}: lex.uz <ExternalLinkIcon className="size-3" aria-hidden />
      </a>
      <span>
        {L.edition}: <span className="font-medium text-foreground" data-testid="ref-edition">{edition ?? L.editionUnknown}</span>
      </span>
      {extra}
    </div>
  );
}

function SearchBox({ value, onChange, L }: { value: string; onChange: (v: string) => void; L: ReferenceTexts }) {
  return (
    <label className="relative block">
      <span className="sr-only">{L.search}</span>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={L.search}
        className="h-11 w-full rounded-xl border border-border bg-card pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="ref-search"
      />
    </label>
  );
}

function Failed({ L, retry }: { L: ReferenceTexts; retry: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/40 p-4 text-sm" role="alert">
      <span>{L.error}</span>
      <Button variant="secondary" size="sm" onClick={retry}>
        {L.retry}
      </Button>
    </div>
  );
}

const Skeleton = () => <div className="skeleton-shimmer h-40 rounded-2xl" aria-hidden />;

// ─────────────────────────── Qoidalar ───────────────────────────
function RulesTab({ locale, L, chapter, setChapter }: { locale: Locale; L: ReferenceTexts; chapter: string | null; setChapter: (n: string | null) => void }) {
  const { data, error, retry } = useData<RulesData>(getRules);
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    if (!data || !q.trim()) return null;
    return data.chapters.flatMap((c) => c.items.filter((it) => matches(q, it.text)).map((it) => ({ chapter: c, item: it })));
  }, [data, q]);
  if (error) return <Failed L={L} retry={retry} />;
  if (!data) return <Skeleton />;
  const idx = chapter ? data.chapters.findIndex((c) => c.num === chapter) : -1;
  const current = idx >= 0 ? data.chapters[idx] : null;

  return (
    <div className="flex flex-col gap-4" data-testid="ref-rules">
      <SourceLine source={data.source} locale={locale} L={L} />
      <SearchBox value={q} onChange={setQ} L={L} />
      {hits ? (
        <section aria-live="polite">
          <p className="mb-2 text-xs text-muted-foreground" data-testid="ref-results">{hits.length ? L.results(hits.length) : L.searchEmpty}</p>
          <ul className="flex flex-col gap-2">
            {hits.slice(0, 100).map(({ chapter: c, item }) => (
              <li key={`${c.num}-${item.num}`}>
                <button
                  type="button"
                  onClick={() => {
                    setQ("");
                    setChapter(c.num);
                    requestAnimationFrame(() => document.getElementById(`band-${item.num}`)?.scrollIntoView({ block: "center" }));
                  }}
                  className="w-full rounded-xl border border-border bg-card p-3 text-left text-sm hover:border-primary/50"
                >
                  <span className="text-xs font-semibold text-primary">
                    {L.chapter(c.num)} · {L.item(item.num)}
                  </span>
                  <Official text={item.text} locale={locale} L={L} className="mt-1 line-clamp-3 text-foreground" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : current ? (
        <article className="flex flex-col gap-3" data-testid="ref-chapter">
          <button type="button" onClick={() => setChapter(null)} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeftIcon className="size-4" aria-hidden /> {L.back}
          </button>
          <header>
            <p className="text-xs font-semibold tracking-wide text-primary uppercase">{L.chapter(current.num)}</p>
            <Official as="h2" text={current.title} locale={locale} L={L} className="font-display text-xl font-bold text-foreground" />
          </header>
          {Object.keys(current.intro).length > 0 && <Official text={current.intro} locale={locale} L={L} className="text-sm text-muted-foreground" />}
          <ol className="flex flex-col gap-3">
            {current.items.map((it) => (
              <li key={it.num} id={`band-${it.num}`} className="scroll-mt-24 rounded-xl border border-border bg-card p-3 text-sm leading-relaxed" data-testid="ref-item">
                <span className="mr-1.5 font-semibold text-primary">{it.num}.</span>
                <Official as="span" text={it.text} locale={locale} L={L} className="text-foreground" />
              </li>
            ))}
          </ol>
          <nav className="mt-2 flex items-center justify-between gap-2">
            <Button variant="secondary" size="sm" disabled={idx <= 0} onClick={() => setChapter(data.chapters[idx - 1].num)} data-testid="ref-prev">
              <ChevronLeftIcon className="size-4" aria-hidden /> {L.prev}
            </Button>
            <Button variant="secondary" size="sm" disabled={idx >= data.chapters.length - 1} onClick={() => setChapter(data.chapters[idx + 1].num)} data-testid="ref-next">
              {L.next} <ChevronRightIcon className="size-4" aria-hidden />
            </Button>
          </nav>
        </article>
      ) : (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{L.chapters}</h2>
          <ol className="grid gap-2 sm:grid-cols-2">
            {data.chapters.map((c) => (
              <li key={c.num}>
                <button type="button" onClick={() => setChapter(c.num)} className="flex w-full items-start gap-3 rounded-xl border border-border bg-card p-3 text-left text-sm hover:border-primary/50" data-testid="ref-chapter-link">
                  <span className="min-w-12 font-semibold text-primary">{L.chapter(c.num)}</span>
                  <Official as="span" text={c.title} locale={locale} L={L} className="flex-1 text-foreground" />
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

// ─────────────────────────── Belgilar ───────────────────────────
/** Belgi rasmlari: ro'yxatda bittasi (kichik), ochilganda barcha raqam va ko'rinishlari. */
function SignImages({ nums, images, alt, thumb }: { nums: string[]; images: SignsData["images"]; alt: string; thumb?: boolean }) {
  const all = nums.flatMap((n) => (images?.[n] ?? []).map((img) => ({ n, ...img })));
  if (thumb) {
    const img = all[0];
    return (
      <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-white p-1" aria-hidden={!img} data-testid="ref-sign-thumb" data-has-image={Boolean(img)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img ? <img src={signImageUrl(img.file)} width={img.w} height={img.h} alt={alt} loading="lazy" className="max-h-full w-auto max-w-full object-contain" /> : <span className="text-neutral-400">—</span>}
      </span>
    );
  }
  if (!all.length) return null;
  return (
    <ul className="mb-3 flex flex-wrap gap-2">
      {all.map((img) => (
        <li key={img.file} className="flex flex-col items-center gap-1 rounded-lg bg-white p-2 text-xs font-semibold text-neutral-700">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={signImageUrl(img.file)} width={img.w} height={img.h} alt={`${alt} — ${img.n}`} loading="lazy" className="h-auto max-w-full" />
          {nums.length > 1 && img.n}
        </li>
      ))}
    </ul>
  );
}

function SignsTab({ locale, L }: { locale: Locale; L: ReferenceTexts }) {
  const { data, error, retry } = useData<SignsData>(getSigns);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  if (error) return <Failed L={L} retry={retry} />;
  if (!data) return <Skeleton />;
  const query = q.trim();
  const total = data.groups.reduce((n, g) => n + g.signs.length, 0);
  const groups = data.groups.map((g) => ({ ...g, signs: g.signs.filter((s) => !query || s.nums.some((n) => n.startsWith(query)) || matches(query, s.name, s.desc)) }));
  const found = groups.reduce((n, g) => n + g.signs.length, 0);

  return (
    <div className="flex flex-col gap-4" data-testid="ref-signs">
      <SourceLine source={data.source} locale={locale} L={L} />
      <SearchBox value={q} onChange={setQ} L={L} />
      {query && <p className="text-xs text-muted-foreground" data-testid="ref-results">{found ? L.results(found) : L.searchEmpty}</p>}
      <p className="text-xs text-muted-foreground">{L.signsSheetNote}</p>
      {groups
        .filter((g) => g.signs.length)
        .map((g) => (
          <section key={g.num} className="flex flex-col gap-2" aria-labelledby={`grp-${g.num}`}>
            <h2 id={`grp-${g.num}`} className="font-display text-lg font-bold text-foreground">
              {g.num}. <Official as="span" text={g.title} locale={locale} L={L} />
            </h2>
            {!query && g.sheets.length > 0 && (
              <details className="rounded-xl border border-border bg-card p-3 text-sm">
                <summary className="cursor-pointer font-medium text-foreground">{L.signsSheets}</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {g.sheets.map((id) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={id} src={signSheetUrl(id)} alt={`${L.signsSheets} ${id}`} loading="lazy" className="w-full rounded-lg bg-white" />
                  ))}
                </div>
              </details>
            )}
            <ul className="flex flex-col gap-1.5">
              {g.signs.map((s) => {
                const key = `${g.num}-${s.spec}`;
                const isOpen = open === key;
                return (
                  <li key={key} className="rounded-xl border border-border bg-card" data-testid="ref-sign">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)} className="flex w-full items-start gap-3 p-3 text-left text-sm">
                      <SignImages nums={s.nums} images={data.images} alt={s.name[locale === "ru" ? "ru" : locale === "uz-cyrl" ? "cyrl" : "latn"] ?? s.name.cyrl ?? s.spec} thumb />
                      <span className="min-w-14 font-semibold text-primary">{s.spec}</span>
                      <Official as="span" text={s.name} locale={locale} L={L} className="flex-1 font-medium text-foreground" />
                      <ChevronRightIcon className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} aria-hidden />
                    </button>
                    {isOpen && (
                      <div className="border-t border-border px-3 pt-2 pb-3 text-sm text-muted-foreground" data-testid="ref-sign-desc">
                        <SignImages nums={s.nums} images={data.images} alt={s.spec} />
                        {Object.keys(s.desc).length ? <Official text={s.desc} locale={locale} L={L} /> : <p>{L.noDesc}</p>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      <p className="sr-only">{L.results(total)}</p>
    </div>
  );
}

// ─────────────────────────── Jarimalar ───────────────────────────
function Amount({ range, bhm, locale, L }: { range: { min: number; max: number }; bhm: number; locale: Locale; L: ReferenceTexts }) {
  const fmt = (n: number) => formatNumber(Number(n.toFixed(4)), locale);
  const bh = range.min === range.max ? fmt(range.min) : `${fmt(range.min)}–${fmt(range.max)}`;
  const lo = formatNumber(bhmToSum(range.min, bhm), locale);
  const hi = formatNumber(bhmToSum(range.max, bhm), locale);
  return (
    <span className="whitespace-nowrap">
      <span className="font-semibold text-foreground">{bh}</span> {L.amountBhm} ·{" "}
      <span className="font-semibold text-foreground" data-testid="ref-sum">{range.min === range.max ? lo : `${lo}–${hi}`}</span> {L.amountSum}
    </span>
  );
}

function FinesTab({ locale, L }: { locale: Locale; L: ReferenceTexts }) {
  const { data, error, retry } = useData<FinesData>(getFines);
  const [q, setQ] = useState("");
  if (error) return <Failed L={L} retry={retry} />;
  if (!data) return <Skeleton />;
  const bhm = data.bhm.value;
  const list = data.articles.filter((a) => matches(q, a.title, ...a.parts.flatMap((p) => [p.offence, p.sanction])) || a.num.startsWith(q.trim()));
  const popular = q.trim() ? [] : data.popular.articles.map((n) => data.articles.find((a) => a.num === n)).filter((a): a is FinesData["articles"][number] => Boolean(a));

  const card = (a: FinesData["articles"][number], testId: string) => (
    <li key={`${testId}-${a.num}`} className="rounded-xl border border-border bg-card p-3 text-sm" data-testid={testId}>
      <p className="text-xs font-semibold text-primary">{L.article(a.num)}</p>
      <Official as="h3" text={a.title} locale={locale} L={L} className="font-semibold text-foreground" />
      <ol className="mt-2 flex flex-col gap-2">
        {a.parts.map((p, i) => (
          <li key={i} className="rounded-lg bg-muted/40 p-2.5">
            {a.parts.length > 1 && <p className="text-[0.7rem] font-semibold text-muted-foreground uppercase">{L.part(i + 1)}</p>}
            <Official text={p.offence} locale={locale} L={L} className="text-foreground" />
            <p className="mt-1.5 text-xs text-muted-foreground">
              {p.bhm ? (
                <>
                  {p.bhm.official && <span>{L.forCitizens}: </span>}
                  <Amount range={p.bhm} bhm={bhm} locale={locale} L={L} />
                  {p.bhm.official && (
                    <>
                      <br />
                      <span>{L.forOfficials}: </span>
                      <Amount range={p.bhm.official} bhm={bhm} locale={locale} L={L} />
                    </>
                  )}
                </>
              ) : (
                L.noAmount
              )}
            </p>
            <details className="mt-1 text-xs text-muted-foreground">
              <summary className="cursor-pointer">{L.source}</summary>
              <Official text={p.sanction} locale={locale} L={L} className="mt-1" />
            </details>
          </li>
        ))}
      </ol>
    </li>
  );

  return (
    <div className="flex flex-col gap-4" data-testid="ref-fines">
      <SourceLine
        source={data.source}
        locale={locale}
        L={L}
        extra={
          <a href={data.bhm.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline" data-testid="ref-bhm">
            {L.bhm(formatNumber(bhm, locale), data.bhm.since)} <ExternalLinkIcon className="size-3" aria-hidden />
          </a>
        }
      />
      {STAGING && <p className="rounded-xl border border-gold/40 px-3 py-2 text-xs text-gold" data-testid="ref-fines-hidden">{L.hiddenBadge}</p>}
      <SearchBox value={q} onChange={setQ} L={L} />
      {popular.length > 0 && (
        <section>
          <h2 className="font-display text-lg font-bold text-foreground">{L.popular}</h2>
          {data.popular.needsReview && <p className="mb-2 text-xs text-muted-foreground">{L.popularNote}</p>}
          <ul className="flex flex-col gap-2">{popular.map((a) => card(a, "ref-fine-popular"))}</ul>
        </section>
      )}
      <section>
        <h2 className="mb-2 font-display text-lg font-bold text-foreground">{q.trim() ? (list.length ? L.results(list.length) : L.searchEmpty) : L.all}</h2>
        <ul className="flex flex-col gap-2">{list.map((a) => card(a, "ref-fine"))}</ul>
      </section>
    </div>
  );
}

export default function ReferenceView() {
  const { t, locale } = useLocale();
  const L = t.reference;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [meta, setMeta] = useState<RefMeta | null>(null);
  useEffect(() => {
    getReferenceMeta().then(setMeta).catch(() => setMeta({ tabs: { rules: true, signs: false, fines: false } }));
  }, []);
  const tabs = TABS.filter((tab) => meta?.tabs[tab] ?? tab === "rules");
  const wanted = params.get("tab") as Tab | null;
  const tab: Tab = wanted && tabs.includes(wanted) ? wanted : "rules";
  const chapter = params.get("bob");

  const go = (next: { tab?: Tab; bob?: string | null }) => {
    const p = new URLSearchParams(params.toString());
    if (next.tab) {
      p.set("tab", next.tab);
      p.delete("bob");
    }
    if (next.bob !== undefined) {
      if (next.bob) p.set("bob", next.bob);
      else p.delete("bob");
    }
    router.replace(`${pathname}?${p.toString()}`, { scroll: next.bob !== undefined });
  };

  return (
    <div className="flex flex-col gap-5" data-testid="reference-page">
      <header>
        <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold text-foreground sm:text-3xl">
          <ScrollTextIcon className="size-6 text-primary" aria-hidden />
          {L.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{meta?.tabs.fines ? L.desc : L.descNoFines}</p>
      </header>
      <div role="tablist" aria-label={L.title} className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {tabs.map((id) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => go({ tab: id })}
            className={cn(
              "shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
              tab === id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
            data-testid={`ref-tab-${id}`}
          >
            {L.tabs[id]}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "rules" && <RulesTab locale={locale} L={L} chapter={chapter} setChapter={(n) => go({ bob: n })} />}
        {tab === "signs" && <SignsTab locale={locale} L={L} />}
        {tab === "fines" && <FinesTab locale={locale} L={L} />}
      </div>
    </div>
  );
}

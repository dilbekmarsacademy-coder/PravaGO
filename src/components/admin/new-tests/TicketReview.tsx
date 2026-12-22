"use client";

// Chiqarilgan biletni ko'rib chiqish: hamma savollar ketma-ket, qidiruv, savol raqamiga o'tish,
// muammoli savollar filtri. Variantlar/javob tahriri TicketQuestionCard'da (tasdiqlash oynasi bilan).

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { SearchIcon } from "lucide-react";
import { adminFetch } from "@/lib/admin/api";
import type { Texts } from "@/lib/admin/ai-import";
import type { TicketData, TicketQuestion } from "@/lib/admin/tickets";
import { Badge } from "@/components/shared/Badge";
import { Button } from "@/components/shared/Button";
import { Modal } from "@/components/shared/Modal";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Tabs, TextInput } from "@/components/admin/ui";
import TicketQuestionCard, { type ConfirmRequest } from "./TicketQuestionCard";

type Lang = keyof Texts;
type Filter = "all" | "explanation" | "ru" | "keyword";
const LANGS: { value: Lang; label: string }[] = [
  { value: "latn", label: "Lotin" },
  { value: "cyrl", label: "Кирилл" },
  { value: "ru", label: "Рус" },
];

function matches(q: TicketQuestion, needle: string): boolean {
  if (!needle) return true;
  const hay = [q.text, ...q.options.map((o) => o.text), q.explanation].flatMap((t) => [t.latn, t.cyrl, t.ru]).join("\n").toLowerCase();
  return hay.includes(needle);
}

const FILTERS: Record<Filter, (q: TicketQuestion) => boolean> = {
  all: () => true,
  explanation: (q) => q.explanationHidden,
  ru: (q) => q.ruMissing,
  keyword: (q) => q.answerKeywordMissing,
};

export default function TicketReview({ ticketId }: { ticketId: string }) {
  const [data, setData] = useState<TicketData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("latn");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [jump, setJump] = useState("");
  const [pending, setPending] = useState<ConfirmRequest | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await adminFetch<TicketData>(`tickets/${ticketId}`));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xatolik");
    }
  }, [ticketId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const confirm = useCallback((req: ConfirmRequest) => {
    resolver.current?.(false);
    setPending(req);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  function closeConfirm(ok: boolean) {
    resolver.current?.(ok);
    resolver.current = null;
    setPending(null);
  }

  function replace(next: TicketQuestion) {
    setData((prev) => (prev ? { ...prev, items: prev.items.map((q) => (q.id === next.id ? next : q)) } : prev));
  }

  function goTo(order: number) {
    // Filtr/qidiruv savolni yashirgan bo'lsa — avval ko'rinadigan qilamiz.
    setSearch("");
    setFilter("all");
    requestAnimationFrame(() => document.getElementById(`q-${order}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function submitJump(e: FormEvent) {
    e.preventDefault();
    const n = Number(jump);
    if (data?.items.some((q) => q.order === n)) goTo(n);
  }

  const needle = search.trim().toLowerCase();
  const visible = useMemo(() => (data ? data.items.filter((q) => FILTERS[filter](q) && matches(q, needle)) : []), [data, filter, needle]);

  if (error && !data) return <ErrorBlock message={error} onRetry={load} />;
  if (!data) return <LoadingBlock />;
  const { ticket, items } = data;
  const count = (f: Filter) => items.filter(FILTERS[f]).length;

  return (
    <>
      <PageHeader
        title={`Ko'rib chiqish: ${ticket.title.uz}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {ticket.groupName && <span>{ticket.groupName}</span>}
            <span>{items.length} savol</span>
            {ticket.published ? <Badge tone="success">saytda ochiq</Badge> : <Badge tone="muted">qoralama</Badge>}
          </span>
        }
      />
      <p className={`mb-4 rounded-xl border px-3 py-2 text-sm ${ticket.published ? "border-warning/40 bg-warning/10" : "border-border bg-surface"}`}>
        {ticket.published
          ? "Bu bilet saytda ochiq — variant va javob o'zgarishlari o'quvchilarga darrov ko'rinadi. "
          : "Bilet hozir qoralama — o'zgarishlar nashr qilingandan keyin ko'rinadi. "}
        O&apos;chirilgan variantlar arxivga tushadi: o&apos;quvchilarning avvalgi natijalari va haftalik arxiv o&apos;zgarmaydi, yangi javoblar yangi to&apos;g&apos;ri javob bo&apos;yicha tekshiriladi.
      </p>

      <div className="z-10 mb-4 flex flex-col gap-2 rounded-2xl border border-border bg-background/95 p-2 backdrop-blur sm:sticky sm:top-0" data-testid="ticket-toolbar">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-48">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Savol, variant yoki izohdan qidirish" className="h-9 w-full pl-8 text-sm" aria-label="Qidirish" data-testid="ticket-search" />
          </label>
          <form onSubmit={submitJump} className="flex items-center gap-1">
            <TextInput value={jump} onChange={(e) => setJump(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="№" className="h-9 w-16 text-sm" aria-label="Savol raqami" data-testid="ticket-jump" />
            <Button size="sm" variant="secondary" type="submit">
              O&apos;tish
            </Button>
          </form>
          <div className="flex gap-1">
            {LANGS.map((l) => (
              <button key={l.value} type="button" onClick={() => setLang(l.value)} className={`rounded-full px-2.5 py-1 text-xs ${lang === l.value ? "bg-brand/15 font-semibold text-brand" : "text-muted-foreground hover:text-foreground"}`}>
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto pb-1" aria-label="Savollar">
          {items.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => goTo(q.order)}
              className={`min-w-8 shrink-0 rounded-lg border px-2 py-1 text-xs font-semibold ${q.explanationHidden || q.answerKeywordMissing ? "border-warning/60 text-warning" : q.ruMissing ? "border-border text-muted-foreground" : "border-border hover:border-brand/60"}`}
              title={`${q.order}-savol`}
            >
              {q.order}
            </button>
          ))}
        </nav>
        <Tabs
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `Hammasi (${items.length})` },
            { value: "explanation", label: `Izoh tekshirilmagan (${count("explanation")})` },
            { value: "ru", label: `Ruscha yo'q (${count("ru")})` },
            { value: "keyword", label: `Javob kaliti yo'q (${count("keyword")})` },
          ]}
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState>Mos savol topilmadi.</EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {visible.map((q) => (
            <TicketQuestionCard key={q.id} q={q} ticketId={ticket.id} lang={lang} confirm={confirm} onChanged={replace} />
          ))}
        </div>
      )}

      <Modal
        open={pending !== null}
        onOpenChange={(open) => !open && closeConfirm(false)}
        title={pending?.title ?? ""}
        description={ticket.published ? "Bu bilet saytda ochiq, o'zgarish o'quvchilarga darrov ko'rinadi." : "Bilet qoralama — o'quvchilarga hali ko'rinmaydi."}
      >
        {pending && pending.lines.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {pending.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Avvalgi natijalar o&apos;zgarmaydi. Izoh variant/javob o&apos;zgarsa yashiriladi va &ldquo;Izoh to&apos;g&apos;ri&rdquo; bosilguncha ko&apos;rinmaydi.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => closeConfirm(false)}>
            Bekor qilish
          </Button>
          <Button onClick={() => closeConfirm(true)} data-testid="ticket-confirm">
            {pending?.confirmLabel ?? "Ha"}
          </Button>
        </div>
      </Modal>
    </>
  );
}

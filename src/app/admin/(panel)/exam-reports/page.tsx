"use client";

// Admin: "Imtihonda tushgan savollar" — foydalanuvchilar yuborgan savollar. Hech biri
// avtomatik chiqarilmaydi: admin holatni o'zgartiradi yoki savolni tanlangan testning
// tahrirlagichida qoralama sifatida ochadi (saqlash — adminning o'z qarori).
// Matnlar faqat matn sifatida ko'rsatiladi (HTML bajarilmaydi).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FilePenLineIcon } from "lucide-react";
import { adminFetch, AdminApiError } from "@/lib/admin/api";
import { cn } from "@/lib/utils";
import { Button, buttonClasses } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";
import { EmptyState, ErrorBlock, Field, LoadingBlock, PageHeader, Pagination, Panel, Select, TextArea } from "@/components/admin/ui";

const STATUSES = { sent: "Yuborildi", reviewing: "Ko'rib chiqilmoqda", added: "Qo'shildi", rejected: "Rad etildi" } as const;
type Status = keyof typeof STATUSES;
const CATEGORIES = ["A", "B", "C", "D", "BE", "CE", "DE"];
const LANGS: Record<string, string> = { "uz-latn": "Lotin", "uz-cyrl": "Kirill", ru: "Rus" };
const TONE: Record<Status, string> = { sent: "border-border text-muted-foreground", reviewing: "border-gold/50 text-gold", added: "border-success/50 text-success", rejected: "border-danger/50 text-danger" };

interface Report {
  id: string;
  language: string;
  category: string;
  examDate: string;
  text: string;
  options: string[];
  correctIndex: number | null;
  comment: string | null;
  status: Status;
  adminNote: string | null;
  questionId: string | null;
  createdAt: string;
  user: { id: string; name: string };
}
interface ListResponse { items: Report[]; total: number; page: number; pageSize: number; counts: Partial<Record<Status, number>> }
interface Collection { id: string; title: { uz: string }; published: boolean }

export default function AdminExamReportsPage() {
  const [filter, setFilter] = useState<{ status: string; category: string; language: string }>({ status: "sent", category: "", language: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);

  const load = useCallback(() => {
    setError(null);
    const q = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(filter)) if (v) q.set(k, v);
    adminFetch<ListResponse>(`exam-reports?${q}`).then(setData).catch((err) => setError(err instanceof AdminApiError ? err.message : "Yuklab bo'lmadi"));
  }, [filter, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  useEffect(() => {
    adminFetch<Collection[]>("collections").then(setCollections).catch(() => setCollections([]));
  }, []);

  const set = (k: keyof typeof filter) => (v: string) => {
    setPage(1);
    setFilter((f) => ({ ...f, [k]: v }));
  };

  return (
    <>
      <PageHeader title="Imtihonda tushgan savollar" subtitle="Foydalanuvchilar yuborgan savollar. Avtomatik chiqarilmaydi — qoralama sifatida ochib, o'zingiz saqlaysiz." />
      <Panel className="mb-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Holat">
            <Select value={filter.status} onChange={(e) => set("status")(e.target.value)} data-testid="er-filter-status">
              <option value="">Hammasi</option>
              {(Object.keys(STATUSES) as Status[]).map((s) => (
                <option key={s} value={s}>{STATUSES[s]}{data?.counts[s] ? ` (${data.counts[s]})` : ""}</option>
              ))}
            </Select>
          </Field>
          <Field label="Toifa">
            <Select value={filter.category} onChange={(e) => set("category")(e.target.value)} data-testid="er-filter-category">
              <option value="">Hammasi</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Til">
            <Select value={filter.language} onChange={(e) => set("language")(e.target.value)}>
              <option value="">Hammasi</option>
              {Object.entries(LANGS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
        </div>
      </Panel>
      {error && <ErrorBlock message={error} onRetry={load} />}
      {!data && !error && <LoadingBlock />}
      {data && data.items.length === 0 && <EmptyState>Bu filtr bo&apos;yicha savol yo&apos;q.</EmptyState>}
      {data && data.items.length > 0 && (
        <div className="flex flex-col gap-3" data-testid="er-list">
          {data.items.map((r) => <ReportCard key={r.id} report={r} collections={collections} onSaved={load} />)}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </div>
      )}
    </>
  );
}

function ReportCard({ report: r, collections, onSaved }: { report: Report; collections: Collection[]; onSaved: () => void }) {
  const [status, setStatus] = useState<Status>(r.status);
  const [note, setNote] = useState(r.adminNote ?? "");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dirty = status !== r.status || note !== (r.adminNote ?? "");

  async function save() {
    setErr(null);
    if (status === "rejected" && !note.trim()) return setErr("Rad etish sababini yozing — foydalanuvchiga ko'rinadi");
    setBusy(true);
    try {
      await adminFetch(`exam-reports/${r.id}`, { method: "PATCH", json: { status, adminNote: note.trim() || null } });
      showToast({ tone: "success", message: "Saqlandi" });
      onSaved();
    } catch (e) {
      setErr(e instanceof AdminApiError ? e.message : "Saqlanmadi");
    } finally {
      setBusy(false);
    }
  }

  const targetInfo = collections.find((c) => c.id === target);
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className={cn("rounded-full border px-2.5 py-0.5 font-semibold", TONE[r.status])}>{STATUSES[r.status]}</span>
        <span className="rounded-full border border-border px-2 py-0.5 font-mono font-semibold">{r.category}</span>
        <span>{LANGS[r.language] ?? r.language}</span>
        <span>· Imtihon: {r.examDate.split("-").reverse().join(".")}</span>
        <span>· {new Date(r.createdAt).toLocaleString("uz-UZ")}</span>
        <span>· {r.user.name}</span>
      </div>
      <p className="mt-2 font-semibold break-words whitespace-pre-line" data-testid="er-text">{r.text}</p>
      <ol className="mt-2 flex flex-col gap-0.5 text-sm">
        {r.options.map((o, i) => (
          <li key={i} className={cn("break-words", r.correctIndex === i ? "font-semibold text-success" : "text-muted-foreground")}>F{i + 1}. {o}{r.correctIndex === i ? " ✓" : ""}</li>
        ))}
      </ol>
      {r.correctIndex === null && <p className="mt-1 text-xs text-gold">Foydalanuvchi to&apos;g&apos;ri javobni bilmaydi</p>}
      {r.comment && <p className="mt-2 rounded-lg bg-muted/50 px-3 py-2 text-sm break-words whitespace-pre-line">Izoh: {r.comment}</p>}

      <div className="mt-4 grid gap-3 border-t border-border pt-4 lg:grid-cols-[12rem_1fr_auto] lg:items-end">
        <Field label="Holat">
          <Select value={status} onChange={(e) => setStatus(e.target.value as Status)} data-testid="er-status">
            {(Object.keys(STATUSES) as Status[]).map((s) => <option key={s} value={s}>{STATUSES[s]}</option>)}
          </Select>
        </Field>
        <Field label="Izoh / rad etish sababi (foydalanuvchiga ko'rinadi)">
          <TextArea rows={1} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid="er-note" />
        </Field>
        <Button size="sm" disabled={!dirty || busy} onClick={save} data-testid="er-save">Saqlash</Button>
      </div>
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Qoralama sifatida ochish — qaysi testga" className="flex-1">
          <Select value={target} onChange={(e) => setTarget(e.target.value)} data-testid="er-target">
            <option value="">Testni tanlang</option>
            {collections.map((c) => <option key={c.id} value={c.id}>{c.title.uz}{c.published ? " — chiqarilgan" : " — qoralama"}</option>)}
          </Select>
        </Field>
        <Link
          href={target ? `/admin/new-tests/${target}/new?report=${r.id}` : "#"}
          aria-disabled={!target}
          className={buttonClasses({ variant: "secondary", size: "sm", className: cn(!target && "pointer-events-none opacity-50") })}
          data-testid="er-open-draft"
        >
          <FilePenLineIcon className="size-4" aria-hidden /> Tahrirlagichda ochish
        </Link>
      </div>
      {targetInfo?.published && <p className="mt-1.5 text-xs text-gold">Bu test chiqarilgan: tahrirlagichda &quot;Saqlash&quot; bossangiz savol o&apos;quvchilarga ko&apos;rinadi.</p>}
      {r.questionId && <p className="mt-1.5 text-xs text-success">Qo&apos;shilgan savol: {r.questionId}</p>}
    </Panel>
  );
}

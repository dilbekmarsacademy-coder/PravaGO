"use client";

// "Imtihonda tushgan savol": yuborish formasi va "Mening yuborgan savollarim".
// Matnlar faqat matn sifatida ko'rsatiladi (React escaping) — HTML bajarilmaydi.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckIcon, InboxIcon, MessageSquareWarningIcon, PlusIcon, SendIcon, XIcon } from "lucide-react";
import { EXAM_CATEGORIES, type ExamCategory } from "@/config/exam-categories";
import { createExamReport, myExamReports, type ExamReport, type ExamReportStatus } from "@/lib/api/community";
import { ApiError } from "@/lib/api/session";
import { LOCALE_META, type Locale } from "@/lib/i18n/dictionary";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatDateTime } from "@/lib/test/timer";
import { cn } from "@/lib/utils";
import { Button } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";

type Tab = "send" | "mine";
const MAX_OPTIONS = 6;
const MIN_OPTIONS = 2;

/** Toshkent bo'yicha bugungi sana (input[type=date] max). */
function todayTashkent(): string {
  return new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
}

const STATUS_STYLE: Record<ExamReportStatus, string> = {
  sent: "border-border text-muted-foreground",
  reviewing: "border-gold/50 text-gold",
  added: "border-success/50 text-success",
  rejected: "border-danger/50 text-danger",
};

export default function ExamReportsPage() {
  const { t } = useLocale();
  const L = t.community.reports;
  const [tab, setTab] = useState<Tab>("send");
  const [data, setData] = useState<{ items: ExamReport[]; todayCount: number; dailyLimit: number } | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    myExamReports().then(setData).catch(() => setError(true));
  }, []);

  useEffect(() => {
    // "Mening yuborgan savollarim" to'g'ridan-to'g'ri havola bilan ochiladi (?tab=mine).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (new URLSearchParams(window.location.search).get("tab") === "mine") setTab("mine");
    load();
  }, [load]);

  function switchTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "mine") url.searchParams.set("tab", "mine");
    else url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }

  return (
    <div className="flex flex-col gap-6" data-testid="exam-reports-page">
      <header>
        <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold text-foreground sm:text-3xl">
          <MessageSquareWarningIcon className="size-6 text-neon-orange" aria-hidden />
          {L.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{L.desc}</p>
      </header>

      <div role="tablist" aria-label={L.title} className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-card p-1 sm:inline-grid sm:w-auto sm:self-start">
        {(["send", "mine"] as const).map((key) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => switchTab(key)}
            data-testid={`exam-reports-tab-${key}`}
            className={cn(
              "rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              tab === key ? "bg-gradient-to-r from-brand to-brand-2 text-brand-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {key === "send" ? L.tabSend : L.tabMine}
            {key === "mine" && data && data.items.length > 0 && <span className="ml-1.5 opacity-80">({data.items.length})</span>}
          </button>
        ))}
      </div>

      {tab === "send" ? (
        <ReportForm todayCount={data?.todayCount ?? 0} dailyLimit={data?.dailyLimit ?? 10} onSent={() => { load(); switchTab("mine"); }} />
      ) : (
        <MyReports data={data} error={error} onRetry={load} onCreate={() => switchTab("send")} />
      )}
    </div>
  );
}

function ReportForm({ todayCount, dailyLimit, onSent }: { todayCount: number; dailyLimit: number; onSent: () => void }) {
  const { t, locale } = useLocale();
  const L = t.community.reports;
  const [language, setLanguage] = useState<Locale>(locale);
  const [category, setCategory] = useState<ExamCategory>("B");
  const [examDate, setExamDate] = useState("");
  const [text, setText] = useState("");
  const [options, setOptions] = useState<string[]>(["", "", ""]);
  const [correct, setCorrect] = useState<number | null | undefined>(undefined);
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<Partial<Record<"text" | "options" | "correct" | "date" | "form", string>>>({});
  const [busy, setBusy] = useState(false);
  const limitReached = todayCount >= dailyLimit;

  function setOption(i: number, value: string) {
    setOptions((prev) => prev.map((o, j) => (j === i ? value : o)));
  }
  function removeOption(i: number) {
    setOptions((prev) => prev.filter((_, j) => j !== i));
    setCorrect((c) => (c === i ? undefined : typeof c === "number" && c > i ? c - 1 : c));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = options.map((o) => o.trim());
    const next: typeof errors = {};
    if (text.trim().length < 5) next.text = L.errors.text;
    if (trimmed.length < MIN_OPTIONS || trimmed.some((o) => !o)) next.options = L.errors.options;
    else if (new Set(trimmed.map((o) => o.toLowerCase())).size !== trimmed.length) next.options = L.errors.optionsDuplicate;
    if (correct === undefined) next.correct = L.errors.correct;
    if (!examDate) next.date = L.errors.date;
    else if (examDate > todayTashkent()) next.date = L.errors.future;
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await createExamReport({ language, category, examDate, text: text.trim(), options: trimmed, correctIndex: correct ?? null, ...(comment.trim() ? { comment: comment.trim() } : {}) });
      showToast({ tone: "success", message: L.sent });
      setText("");
      setOptions(["", "", ""]);
      setCorrect(undefined);
      setComment("");
      onSent();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      const map: Record<string, typeof errors> = {
        EXAM_REPORT_LIMIT: { form: L.errors.limit },
        EXAM_REPORT_DATE_FUTURE: { date: L.errors.future },
        EXAM_REPORT_DATE: { date: L.errors.date },
        EXAM_REPORT_TEXT: { text: L.errors.text },
        EXAM_REPORT_OPTIONS: { options: L.errors.options },
        EXAM_REPORT_OPTIONS_DUPLICATE: { options: L.errors.optionsDuplicate },
        EXAM_REPORT_CORRECT: { correct: L.errors.correct },
        NOT_REGISTERED: { form: L.errors.notRegistered },
      };
      setErrors((code && map[code]) || { form: L.errors.generic });
    } finally {
      setBusy(false);
    }
  }

  const field = "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-brand focus-visible:ring-2 focus-visible:ring-ring";
  const label = "mb-1.5 block text-sm font-semibold text-foreground";
  const errorText = (msg?: string, id?: string) => msg && <p id={id} className="mt-1.5 text-xs font-medium text-danger" role="alert">{msg}</p>;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 sm:p-6" data-testid="exam-report-form">
      <p className={cn("text-xs font-semibold", limitReached ? "text-danger" : "text-muted-foreground")} data-testid="exam-report-today">
        {L.today(todayCount, dailyLimit)}
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="er-lang" className={label}>{L.language}</label>
          <select id="er-lang" value={language} onChange={(e) => setLanguage(e.target.value as Locale)} className={field} data-testid="exam-report-language">
            {LOCALE_META.map((m) => (
              <option key={m.value} value={m.value}>{L.languages[m.value]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="er-cat" className={label}>{L.category}</label>
          <select id="er-cat" value={category} onChange={(e) => setCategory(e.target.value as ExamCategory)} className={field} data-testid="exam-report-category">
            {EXAM_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="er-date" className={label}>{L.examDate}</label>
          <input id="er-date" type="date" value={examDate} max={todayTashkent()} min="2020-01-01" onChange={(e) => setExamDate(e.target.value)} className={field} aria-invalid={Boolean(errors.date)} aria-describedby={errors.date ? "er-date-err" : undefined} data-testid="exam-report-date" />
          {errorText(errors.date, "er-date-err")}
        </div>
      </div>

      <div>
        <label htmlFor="er-text" className={label}>{L.text}</label>
        <textarea id="er-text" value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} placeholder={L.textPlaceholder} className={cn(field, "resize-y")} aria-invalid={Boolean(errors.text)} aria-describedby="er-text-hint" data-testid="exam-report-text" />
        <p id="er-text-hint" className="mt-1.5 text-xs text-muted-foreground">{L.noImage}</p>
        {errorText(errors.text)}
      </div>

      <fieldset>
        <legend className={label}>{L.options}</legend>
        <p className="mb-2 text-xs text-muted-foreground">{L.correct}</p>
        <ul className="flex flex-col gap-2" data-testid="exam-report-options">
          {options.map((o, i) => (
            <li key={i} className="flex items-center gap-2">
              <label className={cn("flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border text-sm font-bold transition-colors", correct === i ? "border-success bg-success/15 text-success" : "border-border text-muted-foreground hover:border-success/60")}>
                <input type="radio" name="er-correct" className="sr-only" checked={correct === i} onChange={() => setCorrect(i)} aria-label={`${L.correct}: ${L.option(i + 1)}`} data-testid={`exam-report-correct-${i}`} />
                {correct === i ? <CheckIcon className="size-4" aria-hidden /> : `F${i + 1}`}
              </label>
              <input value={o} onChange={(e) => setOption(i, e.target.value)} maxLength={500} placeholder={L.option(i + 1)} aria-label={L.option(i + 1)} className={field} data-testid={`exam-report-option-${i}`} />
              {options.length > MIN_OPTIONS && (
                <button type="button" onClick={() => removeOption(i)} aria-label={L.removeOption(i + 1)} className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground hover:border-danger/60 hover:text-danger focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  <XIcon className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
        {options.length < MAX_OPTIONS && (
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => setOptions((p) => [...p, ""])} data-testid="exam-report-add-option">
            <PlusIcon className="size-4" aria-hidden /> {L.addOption}
          </Button>
        )}
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-foreground">
          <input type="radio" name="er-correct" checked={correct === null} onChange={() => setCorrect(null)} className="size-4 accent-[var(--color-gold)]" data-testid="exam-report-dont-know" />
          {L.dontKnow}
        </label>
        {errorText(errors.options)}
        {errorText(errors.correct)}
      </fieldset>

      <div>
        <label htmlFor="er-comment" className={label}>{L.comment}</label>
        <textarea id="er-comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={1000} className={cn(field, "resize-y")} data-testid="exam-report-comment" />
      </div>

      {errors.form && (
        <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground" data-testid="exam-report-error">
          {errors.form}
        </p>
      )}
      <Button type="submit" disabled={busy || limitReached} className="self-start" data-testid="exam-report-submit">
        <SendIcon className="size-4" aria-hidden />
        {busy ? L.sending : L.submit}
      </Button>
    </form>
  );
}

function MyReports({ data, error, onRetry, onCreate }: { data: { items: ExamReport[] } | null; error: boolean; onRetry: () => void; onCreate: () => void }) {
  const { t } = useLocale();
  const L = t.community.reports;
  if (error) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5" role="alert">
        <p className="text-sm">{L.errors.generic}</p>
        <Button variant="secondary" size="sm" onClick={onRetry}>{t.kv2.mockExam.retry}</Button>
      </div>
    );
  }
  if (!data) return <div className="skeleton-shimmer h-40 rounded-2xl" aria-hidden />;
  if (data.items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center" data-testid="exam-reports-empty">
        <InboxIcon className="size-8 text-muted-foreground" aria-hidden />
        <p className="font-display text-lg font-bold text-foreground">{L.empty}</p>
        <Button onClick={onCreate} className="mt-1">{L.emptyCta}</Button>
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-3" data-testid="exam-reports-list">
      {data.items.map((r) => (
        <li key={r.id} className="rounded-2xl border border-border bg-card p-4 sm:p-5" data-testid="exam-report-item">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className={cn("rounded-full border px-2.5 py-0.5 font-semibold", STATUS_STYLE[r.status])} data-testid="exam-report-status">{L.statuses[r.status]}</span>
            <span className="rounded-full border border-border px-2 py-0.5 font-mono font-semibold">{r.category}</span>
            <span>{L.examOn(r.examDate.split("-").reverse().join("."))}</span>
            <span>· {L.sentAt(formatDateTime(r.createdAt))}</span>
          </div>
          <p className="mt-2 font-semibold break-words whitespace-pre-line text-foreground" data-testid="exam-report-text-view">{r.text}</p>
          <ol className="mt-2 flex flex-col gap-1 text-sm">
            {r.options.map((o, i) => (
              <li key={i} className={cn("break-words", r.correctIndex === i ? "font-semibold text-success" : "text-muted-foreground")}>
                F{i + 1}. {o}
                {r.correctIndex === i && <span className="ml-1.5 text-xs">({L.correctMark})</span>}
              </li>
            ))}
          </ol>
          {r.correctIndex === null && <p className="mt-1 text-xs text-muted-foreground">{L.unknownAnswer}</p>}
          {r.comment && <p className="mt-2 text-sm break-words whitespace-pre-line text-muted-foreground">{r.comment}</p>}
          {r.adminNote && (
            <p className="mt-3 rounded-xl border border-border bg-background px-3 py-2 text-sm break-words" data-testid="exam-report-admin-note">
              <span className="font-semibold text-foreground">{L.adminNote}: </span>
              {r.adminNote}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

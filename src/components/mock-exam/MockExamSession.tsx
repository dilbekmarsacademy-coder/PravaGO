"use client";

// Imtihon jarayoni. Vaqt serverda: klient `remainingMs` dan sanaydi, nol bo'lganda
// serverdan holatni qayta oladi (server o'zi yakunlaydi). Javob tanlanganda darhol
// saqlanadi; yakunlaguncha o'zgartirish mumkin. To'g'ri javob ko'rsatilmaydi.
//
// Skrinshotga qarshi choralar (to'liq oldini olib bo'lmaydi, va'da qilinmaydi):
// telefon raqami va ID bilan xira suv belgisi; nusxalash, o'ng tugma va chop etish
// yopiq; sahifadan chiqilganda savol xiralashadi.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type MouseEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeOffIcon,
  TimerIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api/session";
import {
  answerMockExam,
  finishMockExam,
  getMockExam,
  getMockExamQuestions,
  type MockExamQuestion,
  type MockExamState,
} from "@/lib/api/mock-exam";
import { localize } from "@/lib/i18n/localized";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatPhone } from "@/lib/phone";
import { formatClock, getTimeUrgency } from "@/lib/test/timer";
import { Button } from "@/components/shared/Button";
import { Modal } from "@/components/shared/Modal";
import { AnswerOption } from "@/components/test/AnswerOption";
import { QuestionImage } from "@/components/test/QuestionImage";

export function MockExamSession({
  initial,
  onDone,
}: {
  initial: MockExamState;
  onDone: () => void;
}) {
  const { t, locale } = useLocale();
  const L = t.kv2.mockExam;
  const [questions, setQuestions] = useState<MockExamQuestion[] | null>(null);
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [index, setIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState(
    Math.ceil(initial.remainingMs / 1000),
  );
  const [saveError, setSaveError] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [hidden, setHidden] = useState(false);
  // Server muddati klient soatida (useEffect ichida o'rnatiladi — render toza qoladi).
  const deadline = useRef(0);
  const router = useRouter();
  // Sahifadan chiqish: vaqt to'xtamasligi haqida ogohlantirish (ilova ichidagi havolalar).
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const total = initial.total;

  useEffect(() => {
    getMockExamQuestions(initial.id)
      .then((qs) => {
        setQuestions(qs);
        setSelected(
          Object.fromEntries(
            qs
              .filter((q) => q.selectedOptionId)
              .map((q) => [q.position, q.selectedOptionId!]),
          ),
        );
        // Qayta yuklanganda — birinchi javobsiz savoldan.
        const first = qs.findIndex((q) => !q.selectedOptionId);
        setIndex(first >= 0 ? first : 0);
      })
      .catch(onDone);
  }, [initial.id, onDone]);

  // Taymer: server muddatiga qarab; nolda server holati (u o'zi yakunlaydi).
  useEffect(() => {
    deadline.current = Date.now() + initial.remainingMs;
    const timer = window.setInterval(() => {
      const left = Math.max(
        0,
        Math.ceil((deadline.current - Date.now()) / 1000),
      );
      setRemainingSec(left);
      if (left === 0) {
        window.clearInterval(timer);
        getMockExam(initial.id).finally(onDone);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [initial.id, initial.remainingMs, onDone]);

  // Imtihon rejimi: yon menyu yashirinadi; brauzer yopilsa/yangilansa — tizim ogohlantirishi;
  // ilova ichidagi havola bosilsa — o'z oynamiz ("vaqt to'xtamaydi").
  useEffect(() => {
    document.documentElement.dataset.examMode = "1";
    const beforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: globalThis.MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (
        !a ||
        a.target === "_blank" ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      const url = new URL(a.href, window.location.href);
      if (
        url.origin !== window.location.origin ||
        url.pathname === window.location.pathname
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      delete document.documentElement.dataset.examMode;
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  // Sahifadan chiqilganda (boshqa ilova, tab) savol xiralashadi.
  useEffect(() => {
    const hide = () => setHidden(true);
    const show = () => setHidden(document.visibilityState !== "visible");
    window.addEventListener("blur", hide);
    window.addEventListener("focus", show);
    document.addEventListener("visibilitychange", show);
    return () => {
      window.removeEventListener("blur", hide);
      window.removeEventListener("focus", show);
      document.removeEventListener("visibilitychange", show);
    };
  }, []);

  const answered = Object.keys(selected).length;
  const current = questions?.[index];

  const choose = useCallback(
    async (position: number, optionId: string) => {
      const before = selected[position];
      setSelected((prev) => ({ ...prev, [position]: optionId }));
      setSaveError(false);
      try {
        const s = await answerMockExam(initial.id, position, optionId);
        deadline.current = Date.now() + s.remainingMs;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) return onDone();
        setSelected((prev) => {
          const next = { ...prev };
          if (before) next[position] = before;
          else delete next[position];
          return next;
        });
        setSaveError(true);
      }
    },
    [initial.id, onDone, selected],
  );

  async function finish() {
    setFinishing(true);
    try {
      await finishMockExam(initial.id);
    } finally {
      onDone();
    }
  }

  const block = (e: ClipboardEvent | MouseEvent) => e.preventDefault();
  const urgency = getTimeUrgency(remainingSec, initial.minutes * 60);
  const watermark = useMemo(
    () =>
      `${formatPhone(initial.watermark.phone, "")} · ${initial.watermark.id}`,
    [initial.watermark],
  );

  return (
    <div
      className="exam-protected relative flex flex-col gap-4 select-none"
      onCopy={block}
      onCut={block}
      onContextMenu={block}
      onDragStart={block}
      data-testid="mock-exam-session"
    >
      {/* Xira suv belgisi (telefon va ID) — butun maydon bo'ylab takrorlanadi. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
        data-testid="mock-exam-watermark"
      >
        <div className="absolute -inset-1/2 flex rotate-[-24deg] flex-wrap content-start gap-x-16 gap-y-14 opacity-[0.06]">
          {Array.from({ length: 120 }, (_, i) => (
            <span
              key={i}
              className="font-mono text-sm whitespace-nowrap text-foreground"
            >
              {watermark}
            </span>
          ))}
        </div>
      </div>

      <header
        className="sticky top-0 z-30 -mx-4 flex items-center justify-between gap-2 border-b border-border bg-background/95 px-4 py-2 backdrop-blur sm:top-2 sm:mx-0 sm:rounded-2xl sm:border sm:bg-card/95 sm:py-3"
        data-testid="mock-exam-header"
      >
        <div className="min-w-0">
          <h1 className="hidden font-display text-lg font-bold text-foreground sm:block">
            {L.title}
          </h1>
          <p
            className="font-mono text-sm font-semibold text-foreground tabular-nums sm:font-sans sm:text-xs sm:font-normal sm:text-muted-foreground"
            data-testid="mock-exam-progress"
          >
            {/* Telefonda qisqa: taymer va tugma bilan bir qatorga sig'ishi kerak. */}
            <span className="whitespace-nowrap sm:hidden" aria-label={L.answeredOf(answered, total)}>
              {answered} / {total}
            </span>
            <span className="hidden sm:inline">{L.answeredOf(answered, total)}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div
            className={cn(
              "flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1 font-mono text-base font-bold tabular-nums sm:gap-2 sm:px-3 sm:py-1.5 sm:text-lg",
              urgency === "critical"
                ? "bg-danger/15 text-danger"
                : urgency === "warning"
                  ? "bg-warning/15 text-warning"
                  : "bg-foreground/[0.05] text-foreground",
            )}
            aria-label={L.timeLeft}
            role="timer"
            data-testid="mock-exam-timer"
          >
            <TimerIcon className="size-4 shrink-0" aria-hidden />
            {formatClock(remainingSec)}
          </div>
          <Button
            size="sm"
            onClick={() => setFinishOpen(true)}
            data-testid="mock-exam-finish"
          >
            {L.finish}
          </Button>
        </div>
      </header>

      <nav
        aria-label={L.answeredOf(answered, total)}
        className="rounded-2xl border border-border bg-card p-2 sm:p-3"
      >
        <ol
          className="grid grid-cols-10 gap-1 sm:grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] sm:gap-1.5"
          data-testid="mock-exam-nav"
        >
          {Array.from({ length: total }, (_, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-current={i === index ? "step" : undefined}
                aria-label={`${L.questionNo(i + 1)}${selected[i] ? " ✓" : ""}`}
                data-answered={Boolean(selected[i])}
                className={cn(
                  "h-7 w-full rounded-md border font-mono text-xs font-semibold tabular-nums transition-colors sm:h-9 sm:rounded-lg sm:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  selected[i]
                    ? "border-brand/50 bg-brand/15 text-foreground"
                    : "border-border text-muted-foreground hover:text-foreground",
                  i === index && "ring-2 ring-brand",
                )}
              >
                {i + 1}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section
        className="relative rounded-2xl border border-border bg-card p-4 sm:p-6"
        aria-live="polite"
      >
        {!current && (
          <div className="skeleton-shimmer h-64 rounded-xl" aria-hidden />
        )}
        {current && (
          <div
            className={cn(
              "transition-[filter] duration-150",
              hidden && "pointer-events-none blur-md",
            )}
            data-testid="mock-exam-question"
            data-blurred={hidden}
          >
            <p className="text-xs font-semibold text-muted-foreground">
              {L.question(index + 1, total)}
            </p>
            <p className="mt-2 text-base leading-relaxed font-semibold text-foreground sm:text-lg">
              {localize(current.question.text, locale)}
            </p>
            {current.question.imageUrl && (
              <div className="mt-3 max-w-xl">
                <QuestionImage
                  src={current.question.imageUrl}
                  smallSrc={current.question.imageSmallUrl ?? null}
                  alt={localize(current.question.text, locale)}
                  width={current.question.imageWidth}
                  height={current.question.imageHeight}
                />
              </div>
            )}
            <div className="mt-4 flex flex-col gap-2">
              {current.question.options.map((o, i) => (
                <AnswerOption
                  key={o.id}
                  label={`F${i + 1}`}
                  text={localize(o.text, locale)}
                  state={
                    selected[current.position] === o.id ? "selected" : "idle"
                  }
                  disabled={remainingSec === 0}
                  onSelect={() => choose(current.position, o.id)}
                />
              ))}
            </div>
          </div>
        )}
        {hidden && (
          <p
            className="absolute inset-x-4 top-1/2 z-20 flex -translate-y-1/2 items-center justify-center gap-2 rounded-xl bg-background/90 px-4 py-3 text-center text-sm font-semibold text-foreground"
            role="status"
          >
            <EyeOffIcon className="size-4" aria-hidden />
            {L.blurred}
          </p>
        )}
        {saveError && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground"
            data-testid="mock-exam-save-error"
          >
            {L.saveError}
          </p>
        )}
      </section>

      <div className="relative z-20 flex items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
        >
          <ChevronLeftIcon className="size-4" aria-hidden />
          {L.prev}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
          disabled={index >= total - 1}
          data-testid="mock-exam-next"
        >
          {L.next}
          <ChevronRightIcon className="size-4" aria-hidden />
        </Button>
      </div>

      <Modal
        open={leaveTo !== null}
        onOpenChange={(open) => !open && setLeaveTo(null)}
        title={L.leaveTitle}
        description={L.leaveDesc}
      >
        <div
          className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
          data-testid="mock-exam-leave-dialog"
        >
          <Button variant="secondary" onClick={() => setLeaveTo(null)}>
            {L.backToExam}
          </Button>
          <Button
            onClick={() => {
              const to = leaveTo;
              setLeaveTo(null);
              if (to) router.push(to);
            }}
            data-testid="mock-exam-leave-confirm"
          >
            {L.leaveConfirm}
          </Button>
        </div>
      </Modal>

      <Modal
        open={finishOpen}
        onOpenChange={(open) => !finishing && setFinishOpen(open)}
        title={L.finishTitle}
        description={
          total - answered > 0
            ? L.finishUnanswered(total - answered)
            : L.finishAll
        }
      >
        <div
          className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
          data-testid="mock-exam-finish-dialog"
          data-unanswered={total - answered}
        >
          <Button
            variant="secondary"
            onClick={() => setFinishOpen(false)}
            disabled={finishing}
          >
            {L.backToExam}
          </Button>
          <Button
            onClick={finish}
            disabled={finishing}
            data-testid="mock-exam-finish-confirm"
          >
            {finishing ? L.finishing : L.finishConfirm}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

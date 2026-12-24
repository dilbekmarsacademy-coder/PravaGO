"use client";

// Imtihon savoli tahlili: savol, rasm, foydalanuvchi javobi va to'g'ri javob.
// Izoh faqat obunachiga (server obunasizga null beradi). Matnlar React orqali —
// HTML sifatida bajarilmaydi.

import { CheckCircle2Icon, CircleDashedIcon, LockIcon, XCircleIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MockExamReviewItem } from "@/lib/api/mock-exam";
import { localize } from "@/lib/i18n/localized";
import { useLocale } from "@/lib/i18n/useLocale";
import { AnswerOption } from "@/components/test/AnswerOption";
import { QuestionImage } from "@/components/test/QuestionImage";

/** Izoh matni ko'pincha "Izoh: ..." bilan boshlanadi — sarlavha bilan takrorlanmasin. */
export function stripExplanationLabel(text: string): string {
  return text.replace(/^\s*(izoh|изоҳ|изох|пояснение|объяснение)\s*[:.\-–—]\s*/iu, "");
}

export function ReviewItem({ item, meta }: { item: MockExamReviewItem; meta?: string }) {
  const { t, locale } = useLocale();
  const L = t.kv2.mockExam;
  const q = item.question;
  const text = localize(q.text, locale);
  const Icon = item.result === "correct" ? CheckCircle2Icon : item.result === "wrong" ? XCircleIcon : CircleDashedIcon;
  const source = localize(q.source, locale);
  return (
    <article className="rounded-2xl border border-border bg-card p-4 sm:p-5" data-testid="review-item" data-result={item.result}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Icon className={cn("size-4", item.result === "correct" ? "text-success" : item.result === "wrong" ? "text-danger" : "text-warning")} aria-hidden />
        <span className="font-semibold text-foreground">{L.questionNo(item.position + 1)}</span>
        {source && <span>· {source}</span>}
        {meta && <span>· {meta}</span>}
      </div>
      <p className="mt-2 font-semibold leading-relaxed text-foreground">{text}</p>
      {q.imageUrl && (
        <div className="mt-3 max-w-md">
          <QuestionImage src={q.imageUrl} smallSrc={q.imageSmallUrl ?? null} alt={text} width={q.imageWidth ?? undefined} height={q.imageHeight ?? undefined} />
        </div>
      )}
      <div className="mt-3 flex flex-col gap-2">
        {q.options.map((o, i) => (
          <AnswerOption
            key={o.id}
            label={`F${i + 1}`}
            text={localize(o.text, locale)}
            state={o.id === item.correctOptionId ? "correct" : o.id === item.selectedOptionId ? "incorrect" : "dimmed"}
            disabled
            onSelect={() => undefined}
          />
        ))}
      </div>
      <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">{L.yourAnswer}</dt>
          <dd className={cn("font-semibold", item.result === "correct" ? "text-success" : "text-danger")}>
            {item.selectedOptionId ? localize(q.options.find((o) => o.id === item.selectedOptionId)?.text ?? {}, locale) : L.noAnswer}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{L.correctAnswer}</dt>
          <dd className="font-semibold text-success">{localize(q.options.find((o) => o.id === item.correctOptionId)?.text ?? {}, locale)}</dd>
        </div>
      </dl>
      {item.explanation ? (
        <div className="mt-3 rounded-xl bg-foreground/[0.04] px-3 py-2.5 text-sm text-foreground/90" data-testid="review-explanation">
          <p className="text-xs font-semibold text-muted-foreground">{L.explanation}</p>
          <p className="mt-0.5 whitespace-pre-line">{stripExplanationLabel(localize(item.explanation, locale))}</p>
        </div>
      ) : item.explanationLocked ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="review-explanation-locked">
          <LockIcon className="size-3.5" aria-hidden />
          {L.explanationLocked}
        </p>
      ) : null}
    </article>
  );
}

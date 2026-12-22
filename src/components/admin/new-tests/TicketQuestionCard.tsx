"use client";

// Chiqarilgan bilet savoli: rasm, matn (o'zgarmaydi — "Savol tahrirlash"da), variantlar (admin
// to'liq boshqaradi — ImportOptionsEditor bilan bir xil), to'g'ri javob, izoh holati, oxirgi tahrir va
// "bekor qilish". Har bir saqlashdan oldin tasdiqlash oynasi (bilet saytda ochiq bo'lishi mumkin).

import Link from "next/link";
import { useState } from "react";
import { EyeIcon, PencilIcon, Undo2Icon } from "lucide-react";
import { adminFetch } from "@/lib/admin/api";
import { formatDateTime } from "@/lib/admin/format";
import { TICKET_ACTION_LABEL, type TicketQuestion } from "@/lib/admin/tickets";
import type { Texts } from "@/lib/admin/ai-import";
import { resolveAssetUrl } from "@/lib/api/test";
import { Badge } from "@/components/shared/Badge";
import { Button, buttonClasses } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";
import ImportOptionsEditor, { type OptionEditPayload } from "./ImportOptionsEditor";

type Lang = keyof Texts;

export interface ConfirmRequest {
  title: string;
  lines: string[];
  confirmLabel: string;
}

function letter(i: number) {
  return `F${i + 1}`;
}

export default function TicketQuestionCard({
  q,
  ticketId,
  lang,
  confirm,
  onChanged,
}: {
  q: TicketQuestion;
  ticketId: string;
  lang: Lang;
  /** Tasdiqlash oynasi: true — admin "Ha" bosdi. */
  confirm: (req: ConfirmRequest) => Promise<boolean>;
  onChanged: (next: TicketQuestion) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const options: Texts[] = q.options.map((o) => o.text);
  const base = `tickets/${ticketId}/questions/${q.id}`;
  const correct = q.correctIndex !== null ? q.options[q.correctIndex] : null;

  async function run(path: string, init: { method: string; json?: unknown }, ok: string): Promise<boolean> {
    setBusy(true);
    try {
      const next = await adminFetch<TicketQuestion>(path, init);
      showToast({ message: ok, tone: "success" });
      setDirty(false);
      onChanged(next);
      return true;
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : "Xatolik", tone: "danger" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function summary(payload: OptionEditPayload): string[] {
    const kept = payload.options.filter((o) => o.from !== null).length;
    const removed = options.length - kept;
    const added = payload.options.length - kept;
    const lines: string[] = [];
    if (removed) lines.push(`${removed} ta variant o'chiriladi (arxivga — eski natijalar buzilmaydi)`);
    if (added) lines.push(`${added} ta yangi variant qo'shiladi`);
    if (payload.options.some((o, i) => o.from !== null && o.from !== i)) lines.push("Variantlar tartibi o'zgaradi");
    if (payload.options.some((o) => o.from !== null && (o.text.latn !== options[o.from].latn || o.text.cyrl !== options[o.from].cyrl || o.text.ru !== options[o.from].ru))) lines.push("Variant matni o'zgaradi");
    if (payload.correctIndex !== undefined) lines.push(`To'g'ri javob: ${letter(payload.correctIndex)} — ${payload.options[payload.correctIndex].text[lang] || payload.options[payload.correctIndex].text.latn}`);
    return lines;
  }

  async function saveOptions(payload: OptionEditPayload): Promise<boolean> {
    const ok = await confirm({ title: `${q.order}-savol: variantlarni saqlash`, lines: summary(payload), confirmLabel: "Ha, saqlash" });
    if (!ok) return false;
    return run(`${base}/options`, { method: "PUT", json: { ...payload, expectedOptionIds: q.options.map((o) => o.id) } }, "Variantlar saqlandi");
  }

  async function pickCorrect(index: number) {
    if (index === q.correctIndex) return;
    const ok = await confirm({ title: `${q.order}-savol: to'g'ri javobni almashtirish`, lines: [`Yangi to'g'ri javob: ${letter(index)} — ${options[index][lang] || options[index].latn}`], confirmLabel: "Ha, almashtirish" });
    if (!ok) return;
    await run(`${base}/options`, { method: "PUT", json: { options: options.map((text, i) => ({ from: i, text })), correctIndex: index, expectedOptionIds: q.options.map((o) => o.id) } }, "To'g'ri javob almashtirildi");
  }

  async function undo() {
    const ok = await confirm({ title: `${q.order}-savol: oxirgi tahrirni bekor qilish`, lines: ["Variantlar, to'g'ri javob, izoh holati va javob kalit so'zi tahrirdan oldingi holatga qaytadi."], confirmLabel: "Ha, bekor qilish" });
    if (ok) await run(`${base}/undo`, { method: "POST", json: {} }, "Oxirgi tahrir bekor qilindi");
  }

  const explanation = q.explanation[lang] || q.explanation.latn || q.explanation.cyrl;
  const image = q.image ? resolveAssetUrl(q.image.url) : null;

  return (
    <article id={`q-${q.order}`} className={`scroll-mt-4 sm:scroll-mt-44 rounded-2xl border-2 bg-card p-3 sm:p-4 ${q.explanationHidden || q.answerKeywordMissing ? "border-warning/50" : "border-border"}`} data-testid="ticket-question">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <span className="font-bold">#{q.order}</span>
        {q.ruMissing && <Badge tone="warning">Ruscha yo&apos;q</Badge>}
        {q.explanationHidden && <Badge tone="warning">Izoh tekshirilmagan</Badge>}
        {q.answerKeywordMissing && <Badge tone="warning">Javob kalit so&apos;zi yo&apos;q</Badge>}
        {q.lastEdit && (
          <span className="text-xs text-muted-foreground" data-testid="ticket-last-edit">
            Oxirgi tahrir: {formatDateTime(q.lastEdit.at)}
            {q.lastEdit.adminName ? `, ${q.lastEdit.adminName}` : ""} · {TICKET_ACTION_LABEL[q.lastEdit.action] ?? q.lastEdit.action}
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-1">
          {q.canUndo && (
            <Button size="sm" variant="ghost" disabled={busy || dirty} onClick={undo} data-testid="ticket-undo">
              <Undo2Icon className="size-4" /> Bekor qilish
            </Button>
          )}
          <Link href={`/admin/questions/${q.id}`} className={buttonClasses({ size: "sm", variant: "ghost" })} title="Savol matni va rasm — mavjud tahrirlovchida">
            <PencilIcon className="size-4" /> Savol tahrirlash
          </Link>
        </div>
      </header>

      <div className={`grid gap-4 ${image ? "lg:grid-cols-[1fr_300px]" : ""}`}>
        <div className="min-w-0">
          <p className="mb-3 font-semibold break-words">{q.text[lang] || q.text.latn || q.text.cyrl}</p>
          <ImportOptionsEditor
            key={`${q.options.map((o) => `${o.id}:${o.text.latn}:${o.text.cyrl}:${o.text.ru}`).join("|")}|${q.correctIndex}`}
            options={options}
            correctIndex={q.correctIndex}
            correctTone="success"
            lang={lang}
            locked={false}
            busy={busy}
            requireCorrect
            onPickCorrect={pickCorrect}
            onSave={saveOptions}
            onDirtyChange={setDirty}
          />
          {correct && (
            <p className="mb-2 rounded-lg bg-surface p-2 text-xs text-muted-foreground" data-testid="ticket-correct">
              Saytdagi to&apos;g&apos;ri javob: <b className="text-foreground">{letter(q.correctIndex ?? 0)} — {correct.text[lang] || correct.text.latn}</b>
            </p>
          )}
          {q.answerKeywordMissing && (
            <p className="mb-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">
              To&apos;g&apos;ri javob o&apos;zgargani uchun javob kalit so&apos;zi olib tashlandi — &ldquo;Savol tahrirlash&rdquo;da qayta belgilang (yoki Kontent → &ldquo;Kalit so&apos;zlar yetishmaydi&rdquo;).
            </p>
          )}
          {explanation ? (
            <div className="rounded-lg border border-border p-2 text-sm">
              <p className="mb-1 text-xs font-semibold text-muted-foreground">Izoh</p>
              <p className="whitespace-pre-line break-words">{explanation}</p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Izoh yo&apos;q.</p>
          )}
          {q.explanationHidden && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-warning/10 p-2 text-xs text-warning" data-testid="ticket-explanation-hidden">
              <span className="min-w-0 flex-1 basis-56">Izoh tekshirilmagan — o&apos;quvchiga ko&apos;rinmaydi. Variant yoki javobga mosligini tekshirib tasdiqlang (matnini &ldquo;Savol tahrirlash&rdquo;da o&apos;zgartirish mumkin).</span>
              <Button size="sm" variant="secondary" disabled={busy || dirty} onClick={() => run(`${base}/confirm-explanation`, { method: "POST", json: {} }, "Izoh tasdiqlandi — o'quvchiga ko'rinadi")} data-testid="ticket-explanation-confirm">
                <EyeIcon className="size-4" /> Izoh to&apos;g&apos;ri
              </Button>
            </div>
          )}
        </div>
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" loading="lazy" className="order-first w-full max-w-sm justify-self-center rounded-xl border border-border object-contain lg:order-none lg:max-w-none" />
        )}
      </div>
    </article>
  );
}

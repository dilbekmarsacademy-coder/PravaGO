"use client";

// Import savoli kartochkasi: matn (3 til), variantlar (admin to'liq boshqaradi: to'g'ri javob,
// o'chirish, qo'shish, tahrirlash, tartib), kalitlar, izoh, manbalar, rasm (asl / tozalangan /
// kesilgan), ko'chirish, o'chirish va tasdiqlash. Admin qarori fayl va AI qiymatlaridan ustun.

import { useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, EraserIcon, EyeIcon, ImageOffIcon, ImageUpIcon, Trash2Icon, UndoIcon } from "lucide-react";
import { adminFetch } from "@/lib/admin/api";
import { CORRECT_BY_LABEL, imageUrl, type ImageVariant, type ImportTestRow, type ReviewQuestion, type Texts } from "@/lib/admin/ai-import";
import { Badge } from "@/components/shared/Badge";
import { Button } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";
import { Field, Select, Spinner, TextArea, TextInput } from "@/components/admin/ui";
import ImageBeforeAfter from "./ImageBeforeAfter";
import ImportOptionsEditor, { type OptionEditPayload } from "./ImportOptionsEditor";
import WatermarkBoxEditor from "./WatermarkBoxEditor";

type Lang = keyof Texts;
const LANGS: { value: Lang; label: string }[] = [
  { value: "latn", label: "Lotin" },
  { value: "cyrl", label: "Кирилл" },
  { value: "ru", label: "Рус" },
];
const VARIANTS: { value: ImageVariant; label: string }[] = [
  { value: "original", label: "Asl" },
  { value: "cleaned", label: "Tozalangan" },
  { value: "crop", label: "Kesilgan" },
];
const MATCH_LABEL: Record<string, string> = {
  same_file: "bir faylda",
  matched: "fayllar mos keldi",
  ai_matched: "AI moslashtirdi",
  unmatched: "javob fayli topilmadi",
};

/** Faqat uch til maydonlari — bazadagi JSON'da ortiqcha kalit bo'lsa ham so'rovga tushmaydi. */
function pickTexts(t: Partial<Texts> | null | undefined): Texts {
  return { cyrl: t?.cyrl ?? "", latn: t?.latn ?? "", ru: t?.ru ?? "" };
}

function letter(i: number) {
  return `F${i + 1}`;
}

export default function ImportQuestionCard({
  q,
  index,
  locked,
  tests,
  testId,
  onChanged,
  onMove,
}: {
  q: ReviewQuestion;
  index: number;
  locked: boolean;
  tests: ImportTestRow[];
  testId: string;
  onChanged: () => void;
  onMove?: (dir: -1 | 1) => void;
}) {
  const d = q.data;
  const [lang, setLang] = useState<Lang>(d.script === "cyrl" ? "cyrl" : "latn");
  const [text, setText] = useState<Texts>(pickTexts(d.text));
  const [optionsDirty, setOptionsDirty] = useState(false);
  const [explanation, setExplanation] = useState<Texts>(pickTexts(d.explanation));
  const [keyQ, setKeyQ] = useState(d.keywords.question ?? "");
  const [keyA, setKeyA] = useState(d.keywords.answer ?? "");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [boxEditor, setBoxEditor] = useState(false);
  const [imgVersion, setImgVersion] = useState(0);

  async function patch(body: Record<string, unknown>, ok?: string) {
    setBusy(true);
    try {
      await adminFetch(`ai-imports/questions/${q.id}`, { method: "PATCH", json: body });
      if (ok) showToast({ message: ok, tone: "success" });
      setDirty(false);
      onChanged();
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : "Xatolik", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  /** Variantlar (o'chirish/qo'shish/tahrir/tartib) va ixtiyoriy to'g'ri javob — bitta so'rovda. */
  async function saveOptions(payload: OptionEditPayload): Promise<boolean> {
    setBusy(true);
    try {
      const res = await adminFetch<{ summary: { correctRemoved: boolean } }>(`ai-imports/questions/${q.id}/options`, { method: "PUT", json: payload });
      showToast({ message: res.summary.correctRemoved ? "Saqlandi. To'g'ri javob o'chirildi — yangisini tanlang" : "Variantlar saqlandi", tone: res.summary.correctRemoved ? "info" : "success" });
      setOptionsDirty(false);
      onChanged();
      return true;
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : "Xatolik", tone: "danger" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function post(path: string, body?: unknown) {
    setBusy(true);
    try {
      await adminFetch(path, body instanceof FormData ? { method: "POST", body } : { method: "POST", json: body ?? {} });
      setImgVersion((v) => v + 1);
      onChanged();
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : "Xatolik", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const hasExplanation = explanation.latn.trim() || explanation.cyrl.trim() || explanation.ru.trim();
    // Faqat cyrl/latn/ru: eski qoralamalarda izohda ortiqcha `script` maydoni bor (backend DTO uni rad etadi).
    patch({ text: pickTexts(text), keywords: { question: keyQ.trim() || null, answer: keyA.trim() || null }, ...(hasExplanation ? { explanation: pickTexts(explanation) } : { clearExplanation: true }) }, "Saqlandi");
  }

  const adminAnswer = d.correctSource === "admin" && d.correctIndex !== null;
  const aiAnswer = !adminAnswer && (d.correctSource === "ai" || d.correctIndex === null);
  const fa = q.fileAnswer;
  const fileAnswerDiffers = fa.found && fa.text !== null && (d.correctIndex === null || d.options[d.correctIndex]?.latn !== fa.text.latn);
  const answerKeyMissing = Boolean(d.keywords.answer && d.correctIndex !== null && !(d.options[d.correctIndex]?.[d.script] ?? "").toLowerCase().includes(d.keywords.answer.toLowerCase()));
  const tone = q.imageProblem ? "border-danger/50" : q.review ? "border-warning/50" : q.approved ? "border-success/40" : "border-border";
  const img = q.image;

  return (
    <article className={`rounded-2xl border-2 bg-card p-4 ${tone}`} data-testid="ai-question" data-review={q.review ? "1" : "0"}>
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <span className="font-bold">#{index + 1}</span>
        {q.approved && <Badge tone="success">Tasdiqlangan</Badge>}
        {d.correctIndex === null ? (
          <Badge tone="warning">Javob yo&apos;q</Badge>
        ) : adminAnswer ? (
          <Badge tone="success">Javob: admin</Badge>
        ) : aiAnswer ? (
          <Badge tone="warning">Javob AI taxmini</Badge>
        ) : (
          <Badge tone="muted">Javob fayldan: {d.correctBy ? CORRECT_BY_LABEL[d.correctBy] ?? d.correctBy : "—"}</Badge>
        )}
        {d.optionsEdited && <Badge tone="muted">Variantlar: admin tahriri</Badge>}
        {!adminAnswer && d.aiDoubt && <Badge tone="warning">AI shubha qildi</Badge>}
        {q.conflict && <Badge tone="warning">Fayllarda turli javob</Badge>}
        {!adminAnswer && (q.matchStatus === "ai_matched" || q.matchStatus === "unmatched") && <Badge tone="warning">{MATCH_LABEL[q.matchStatus]}</Badge>}
        {q.imageProblem && <Badge tone="danger">Rasm muammosi</Badge>}
        {q.ruMissing ? <Badge tone="warning">Ruscha yo&apos;q</Badge> : d.ruNeedsReview && <Badge tone="muted">Ruscha — AI tarjima</Badge>}
        {!adminAnswer && d.confidence === "low" && <Badge tone="warning">Ishonch past</Badge>}
        {d.explanationStale && <Badge tone="warning">Izoh tekshirilmagan</Badge>}
        <div className="ml-auto flex gap-1">
          {LANGS.map((l) => (
            <button key={l.value} type="button" onClick={() => setLang(l.value)} className={`rounded-full px-2.5 py-0.5 text-xs ${lang === l.value ? "bg-brand/15 font-semibold text-brand" : "text-muted-foreground hover:text-foreground"}`}>
              {l.label}
            </button>
          ))}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          {locked ? (
            <p className="mb-3 font-semibold">{text[lang]}</p>
          ) : (
            <TextArea
              value={text[lang]}
              rows={2}
              className="mb-3 font-semibold"
              onChange={(e) => {
                setText({ ...text, [lang]: e.target.value });
                setDirty(true);
              }}
            />
          )}
          <ImportOptionsEditor
            key={`${JSON.stringify(d.options)}|${d.correctIndex}|${d.correctSource}`}
            options={d.options}
            correctIndex={d.correctIndex}
            correctTone={aiAnswer ? "warning" : "success"}
            lang={lang}
            locked={locked}
            busy={busy}
            onPickCorrect={(i) => patch({ correctIndex: i }, "To'g'ri javob belgilandi (admin)")}
            onSave={saveOptions}
            onDirtyChange={setOptionsDirty}
          />

          <p className={`mb-2 rounded-lg p-2 text-xs ${fileAnswerDiffers ? "bg-warning/10 text-warning" : "bg-surface text-muted-foreground"}`} data-testid="ai-file-answer">
            Fayldagi javob:{" "}
            {fa.found && fa.text ? (
              <>
                <b>
                  {fa.index !== null ? `${letter(fa.index)} — ` : ""}
                  {fa.text[lang] || fa.text.latn}
                </b>
                {fileAnswerDiffers && (d.correctIndex === null ? " (o'chirilgan)" : " — admin boshqa javob tanladi")}
              </>
            ) : (
              <b>topilmadi</b>
            )}
            {adminAnswer && " · Saytga admin belgilagan javob chiqadi."}
          </p>
          {answerKeyMissing && <p className="mb-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">Javob kaliti (&ldquo;{d.keywords.answer}&rdquo;) yangi to&apos;g&apos;ri javob matnida topilmadi — kalitni yangilang.</p>}

          {!adminAnswer && d.aiDoubt && <p className="mb-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">AI: {d.aiDoubt}</p>}
          {aiAnswer && d.aiReason && <p className="mb-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">AI asosi: {d.aiReason}</p>}
          {q.conflict && (
            <div className="mb-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">
              Turli fayllarda turli javob: {q.conflict.map((c) => `${c.fileName} → ${c.answer}`).join("; ")}. To&apos;g&apos;ri variantni tanlang.
            </div>
          )}
          {d.matchCandidate && q.matchStatus !== "matched" && q.matchStatus !== "same_file" && (
            <p className="mb-2 text-xs text-muted-foreground">
              Nomzod ({d.matchCandidate.fileName}): {d.matchCandidate.questionText ?? d.matchCandidate.answerText}
              {d.matchScore !== null && ` — o'xshashlik ${Math.round(d.matchScore * 100)}%`}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Savol kaliti${d.keywords.source === "ai" ? " (AI)" : ""}`}>
              <TextInput
                value={keyQ}
                disabled={locked}
                onChange={(e) => {
                  setKeyQ(e.target.value);
                  setDirty(true);
                }}
              />
            </Field>
            <Field label={`Javob kaliti${d.keywords.source === "ai" ? " (AI)" : ""}`}>
              <TextInput
                value={keyA}
                disabled={locked}
                onChange={(e) => {
                  setKeyA(e.target.value);
                  setDirty(true);
                }}
              />
            </Field>
          </div>
          <Field label={`Izoh${d.explanationSource === "ai" ? " (AI yozdi — tasdiqlangach o'quvchiga ko'rinadi)" : ""}`}>
            <TextArea
              rows={2}
              value={explanation[lang]}
              disabled={locked}
              onChange={(e) => {
                setExplanation({ ...explanation, [lang]: e.target.value });
                setDirty(true);
              }}
            />
          </Field>
          {d.explanationStale && (
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-warning/10 p-2 text-xs text-warning" data-testid="ai-explanation-stale">
              <span className="min-w-0 flex-1 basis-56">Variant yoki javob o&apos;zgardi — izoh eskirgan bo&apos;lishi mumkin. Ko&apos;rib tasdiqlamaguningizcha (yoki tahrirlamaguningizcha) o&apos;quvchiga ko&apos;rinmaydi.</span>
              {!locked && (
                <Button size="sm" variant="secondary" disabled={busy || dirty} onClick={() => patch({ confirmExplanation: true }, "Izoh tasdiqlandi")} data-testid="ai-explanation-confirm">
                  <EyeIcon className="size-4" /> Izoh to&apos;g&apos;ri
                </Button>
              )}
            </div>
          )}
          {d.problems.length > 0 && <p className="mb-2 text-xs text-muted-foreground">Muammolar: {d.problems.join("; ")}</p>}
          <p className="text-xs text-muted-foreground">Manba: {d.sources.map((s) => `${s.fileName} (${s.part === "question" ? "savol" : s.part === "answer" ? "javob" : "kalit"})`).join(", ") || "—"}</p>
        </div>

        <div>
          {img ? (
            <div data-testid="ai-image">
              {img.hasCleaned ? (
                <ImageBeforeAfter imageId={img.id} version={imgVersion} boxes={img.boxes} width={img.width} height={img.height} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl(img.id, img.selected === "crop" && !img.hasCrop ? "original" : img.selected, `${imgVersion}-${img.selected}`)} alt="" className="mb-2 w-full rounded-xl border border-border object-contain" />
              )}
              <p className="mb-1 text-xs text-muted-foreground">
                Saytga chiqadi: <b>{VARIANTS.find((v) => v.value === img.selected)?.label ?? img.selected}</b>
              </p>
              <div className="mb-2 grid grid-cols-3 gap-1.5">
                {VARIANTS.filter((v) => v.value === "original" || (v.value === "cleaned" ? img.hasCleaned : img.hasCrop)).map((v) => (
                  <button
                    key={v.value}
                    type="button"
                    disabled={locked || busy}
                    onClick={() => post(`ai-imports/images/${img.id}/select`, { variant: v.value })}
                    className={`overflow-hidden rounded-lg border-2 text-[11px] ${img.selected === v.value ? "border-brand" : "border-transparent hover:border-border-strong"}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageUrl(img.id, v.value, imgVersion)} alt={v.label} className="aspect-video w-full object-cover" />
                    <span className="block py-0.5">{v.label}</span>
                  </button>
                ))}
              </div>
              {img.note && <p className="mb-2 text-xs text-danger">{img.note}</p>}
              {!locked && (
                <div className="flex flex-wrap gap-1.5">
                  {img.selected !== "original" && (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => post(`ai-imports/images/${img.id}/select`, { variant: "original" })} data-testid="use-original-image">
                      <UndoIcon className="size-4" /> Original rasmni ishlat
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => setBoxEditor(true)}>
                    <EraserIcon className="size-4" /> Qayta tozalash
                  </Button>
                  <label className="inline-flex">
                    <span className="sr-only">Rasmni almashtirish</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        const form = new FormData();
                        form.append("file", f, f.name);
                        post(`ai-imports/questions/${q.id}/image`, form);
                      }}
                    />
                    <span className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold hover:bg-surface">
                      <ImageUpIcon className="size-4" /> Almashtirish
                    </span>
                  </label>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => post(`ai-imports/questions/${q.id}/image/remove`)}>
                    <ImageOffIcon className="size-4" /> Olib tashlash
                  </Button>
                </div>
              )}
              {boxEditor && (
                <WatermarkBoxEditor
                  imageId={img.id}
                  initial={img.boxes}
                  onClose={() => setBoxEditor(false)}
                  onDone={() => {
                    setBoxEditor(false);
                    setImgVersion((v) => v + 1);
                    onChanged();
                  }}
                />
              )}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">Rasm yo&apos;q</p>
          )}
        </div>
      </div>

      {!locked && (
        <footer className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {onMove && (
            <>
              <Button size="icon-sm" variant="ghost" aria-label="Yuqoriga" onClick={() => onMove(-1)}>
                <ArrowUpIcon className="size-4" />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Pastga" onClick={() => onMove(1)}>
                <ArrowDownIcon className="size-4" />
              </Button>
            </>
          )}
          {tests.length > 1 && (
            <Select className="h-9 w-auto text-sm" value={testId} onChange={(e) => patch({ testId: e.target.value }, "Boshqa testga ko'chirildi")} aria-label="Testga ko'chirish">
              {tests.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id === testId ? "Shu testda" : `→ ${t.title}`}
                </option>
              ))}
            </Select>
          )}
          <Button size="sm" variant="danger" disabled={busy} onClick={() => patch({ deleted: true }, "Savol olib tashlandi")}>
            <Trash2Icon className="size-4" /> O&apos;chirish
          </Button>
          <div className="ml-auto flex gap-2">
            {dirty && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={save} data-testid="ai-question-save">
                {busy ? <Spinner className="size-4" /> : null} Saqlash
              </Button>
            )}
            {q.approved ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => post(`ai-imports/questions/${q.id}/approve`, { approved: false })}>
                <UndoIcon className="size-4" /> Tasdiqni bekor qilish
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={busy || dirty || optionsDirty || d.correctIndex === null}
                onClick={() => post(`ai-imports/questions/${q.id}/approve`, { approved: true })}
                title={dirty || optionsDirty ? "Avval saqlang" : d.correctIndex === null ? "Avval to'g'ri javobni tanlang" : undefined}
                data-testid="ai-question-approve"
              >
                <CheckIcon className="size-4" /> Tasdiqlash
              </Button>
            )}
          </div>
        </footer>
      )}
    </article>
  );
}

"use client";

// Variantlar ustidan admin nazorati: to'g'ri javobni belgilash, bir yoki bir nechta variantni
// o'chirish, tahrirlash, qo'shish va tartibini o'zgartirish. Ikki joyda ishlatiladi: AI import
// tekshiruvi (ImportQuestionCard) va chiqarilgan biletlar (TicketQuestionCard, `requireCorrect`).
// Lotin ↔ kirill avtomatik transliteratsiya; ruscha alohida (bo'sh bo'lsa — "ruscha yo'q").
// Fayl va AI qiymatlari faqat boshlang'ich taxmin: admin qarori ustun.

import { useMemo, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, PlusIcon, Trash2Icon, UndoIcon } from "lucide-react";
import { MAX_OPTIONS, MIN_OPTIONS, type Texts } from "@/lib/admin/ai-import";
import { cyrillicToLatin, latinToCyrillic } from "@/lib/i18n/translit";
import { Button } from "@/components/shared/Button";
import { Spinner, TextInput } from "@/components/admin/ui";

type Lang = keyof Texts;

export interface OptionEditPayload {
  options: { from: number | null; text: Texts; lang?: Lang }[];
  correctIndex?: number;
}

interface Item {
  key: string;
  from: number | null;
  text: Texts;
  lang?: Lang;
}

const LANG_LABEL: Record<Lang, string> = { latn: "Lotin", cyrl: "Кирилл", ru: "Рус" };

function letter(i: number) {
  return `F${i + 1}`;
}

function initialItems(options: Texts[]): Item[] {
  return options.map((text, i) => ({ key: `o${i}`, from: i, text }));
}

export default function ImportOptionsEditor({
  options,
  correctIndex,
  correctTone,
  lang,
  locked,
  busy,
  onPickCorrect,
  onSave,
  onDirtyChange,
  requireCorrect = false,
}: {
  options: Texts[];
  correctIndex: number | null;
  /** success — fayl yoki admin javobi; warning — AI taxmini. */
  correctTone: "success" | "warning";
  lang: Lang;
  locked: boolean;
  busy: boolean;
  /** Variantlar o'zgarmagan bo'lsa — to'g'ri javob darhol saqlanadi. */
  onPickCorrect: (index: number) => void;
  onSave: (payload: OptionEditPayload) => Promise<boolean>;
  onDirtyChange?: (dirty: boolean) => void;
  /** Chiqarilgan savol javobsiz qolmaydi: to'g'ri javob o'chirilsa, yangisi tanlanmaguncha saqlab bo'lmaydi. */
  requireCorrect?: boolean;
}) {
  const [items, setItems] = useState<Item[]>(() => initialItems(options));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [correctKey, setCorrectKey] = useState<string | null>(correctIndex !== null ? `o${correctIndex}` : null);
  const [correctTouched, setCorrectTouched] = useState(false);
  const [nextId, setNextId] = useState(0);

  const structuralDirty = useMemo(
    () => items.length !== options.length || items.some((it, i) => it.from !== i || it.text.latn !== options[i].latn || it.text.cyrl !== options[i].cyrl || it.text.ru !== options[i].ru),
    [items, options],
  );
  const dirty = structuralDirty || correctTouched;
  const correctRemoved = correctIndex !== null && correctKey === null;
  const canDelete = (n: number) => items.length - n >= MIN_OPTIONS;

  function update(next: Item[], nextCorrect: string | null = correctKey, touched = correctTouched) {
    setItems(next);
    setCorrectKey(nextCorrect);
    setCorrectTouched(touched);
    const isDirty = touched || next.length !== options.length || next.some((it, i) => it.from !== i || it.text.latn !== options[i].latn || it.text.cyrl !== options[i].cyrl || it.text.ru !== options[i].ru);
    onDirtyChange?.(isDirty);
  }

  function reset() {
    setItems(initialItems(options));
    setSelected(new Set());
    setCorrectKey(correctIndex !== null ? `o${correctIndex}` : null);
    setCorrectTouched(false);
    onDirtyChange?.(false);
  }

  function remove(keys: string[]) {
    if (!canDelete(keys.length)) return;
    const drop = new Set(keys);
    setSelected(new Set([...selected].filter((k) => !drop.has(k))));
    update(
      items.filter((it) => !drop.has(it.key)),
      correctKey && drop.has(correctKey) ? null : correctKey,
    );
  }

  function add() {
    if (items.length >= MAX_OPTIONS) return;
    setNextId(nextId + 1);
    update([...items, { key: `n${nextId}`, from: null, text: { latn: "", cyrl: "", ru: "" }, lang }]);
  }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  }

  function edit(i: number, value: string) {
    const it = items[i];
    const text: Texts =
      lang === "latn" ? { ...it.text, latn: value, cyrl: latinToCyrillic(value) } : lang === "cyrl" ? { ...it.text, cyrl: value, latn: cyrillicToLatin(value) } : { ...it.text, ru: value };
    update(items.map((x, k) => (k === i ? { ...x, text, lang } : x)));
  }

  function pick(i: number) {
    if (!dirty) {
      onPickCorrect(i);
      return;
    }
    update(items, items[i].key, true);
  }

  async function save() {
    const idx = correctKey ? items.findIndex((it) => it.key === correctKey) : -1;
    const ok = await onSave({
      options: items.map((it) => ({ from: it.from, text: it.text, ...(it.lang ? { lang: it.lang } : {}) })),
      ...(correctTouched && idx >= 0 ? { correctIndex: idx } : {}),
    });
    if (ok) {
      setSelected(new Set());
      onDirtyChange?.(false);
    }
  }

  const emptyText = items.some((it) => !it.text.latn.trim() || !it.text.cyrl.trim());
  const blockedByCorrect = requireCorrect && correctRemoved;
  const otherLang: Lang | null = lang === "latn" ? "cyrl" : lang === "cyrl" ? "latn" : null;

  return (
    <div className="mb-3" data-testid="ai-options-editor">
      <ul className="flex flex-col gap-2">
        {items.map((it, i) => {
          const correct = correctKey === it.key;
          const base = it.from !== null ? options[it.from] : null;
          const uzChanged = !base || it.text.latn !== base.latn || it.text.cyrl !== base.cyrl;
          const changed = uzChanged || it.text.ru !== base?.ru;
          // Server bilan bir xil qoida: o'zbekcha o'zgarib, ruschasi o'zgarmasa — eski ruscha olib tashlanadi.
          const ruShown = base && uzChanged && it.lang !== "ru" && it.text.ru === base.ru ? "" : it.text.ru.trim();
          return (
            <li
              key={it.key}
              className={`flex flex-wrap items-start gap-2 rounded-xl border p-2 ${correct ? (correctTone === "warning" && !correctTouched ? "border-warning/60 bg-warning/10" : "border-success/50 bg-success/10") : "border-border"}`}
              data-testid="ai-option-row"
            >
              {!locked && (
                <input
                  type="checkbox"
                  className="mt-1.5 size-4 shrink-0 accent-brand"
                  checked={selected.has(it.key)}
                  disabled={busy}
                  onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(it.key);
                    else next.delete(it.key);
                    setSelected(next);
                  }}
                  aria-label={`${letter(i)} — belgilash`}
                  data-testid="ai-option-select"
                />
              )}
              <button
                type="button"
                disabled={locked || busy}
                onClick={() => pick(i)}
                aria-label={`${letter(i)} — to'g'ri javob`}
                aria-pressed={correct}
                className={`mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border ${correct ? "border-success bg-success text-white" : "border-border-strong hover:border-success"}`}
                data-testid="ai-option-correct"
              >
                {correct && <CheckIcon className="size-3" />}
              </button>
              <span className="mt-0.5 text-xs font-bold text-muted-foreground">{letter(i)}</span>
              <div className="min-w-0 flex-1 basis-48">
                {locked ? (
                  <span className="text-sm">{it.text[lang]}</span>
                ) : (
                  <TextInput
                    value={it.text[lang]}
                    className="h-8 w-full text-sm"
                    placeholder={it.from === null ? `Yangi variant (${LANG_LABEL[lang]})` : undefined}
                    onChange={(e) => edit(i, e.target.value)}
                    aria-label={`${letter(i)} matni`}
                    data-testid="ai-option-text"
                  />
                )}
                {!locked && changed && (
                  <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
                    {otherLang && it.text[otherLang] && (
                      <span>
                        {LANG_LABEL[otherLang]}: {it.text[otherLang]}
                      </span>
                    )}
                    {lang !== "ru" && (ruShown ? <span>Рус: {ruShown}</span> : <span className="text-warning">ruscha yo&apos;q</span>)}
                  </p>
                )}
              </div>
              {!locked && (
                <div className="ml-auto flex shrink-0 items-center gap-0.5">
                  <Button size="icon-sm" variant="ghost" aria-label={`${letter(i)} — yuqoriga`} disabled={busy || i === 0} onClick={() => move(i, -1)}>
                    <ArrowUpIcon className="size-4" />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`${letter(i)} — pastga`} disabled={busy || i === items.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDownIcon className="size-4" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`${letter(i)} — o'chirish`}
                    title={canDelete(1) ? undefined : `Kamida ${MIN_OPTIONS} ta variant qolishi kerak`}
                    disabled={busy || !canDelete(1)}
                    onClick={() => remove([it.key])}
                    data-testid="ai-option-delete"
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {!locked && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" disabled={busy || items.length >= MAX_OPTIONS} onClick={add} title={items.length >= MAX_OPTIONS ? `Ko'pi bilan ${MAX_OPTIONS} ta variant` : undefined} data-testid="ai-option-add">
            <PlusIcon className="size-4" /> Variant qo&apos;shish
          </Button>
          {selected.size > 0 && (
            <Button
              size="sm"
              variant="danger"
              disabled={busy || !canDelete(selected.size)}
              title={canDelete(selected.size) ? undefined : `Kamida ${MIN_OPTIONS} ta variant qolishi kerak`}
              onClick={() => remove([...selected])}
              data-testid="ai-option-delete-selected"
            >
              <Trash2Icon className="size-4" /> Belgilanganlarni o&apos;chirish ({selected.size})
            </Button>
          )}
          {dirty && (
            <div className="ml-auto flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" disabled={busy} onClick={reset}>
                <UndoIcon className="size-4" /> Bekor qilish
              </Button>
              <Button size="sm" variant="secondary" disabled={busy || emptyText || blockedByCorrect} title={emptyText ? "Variant matni bo'sh" : blockedByCorrect ? "Avval to'g'ri javobni tanlang" : undefined} onClick={save} data-testid="ai-options-save">
                {busy ? <Spinner className="size-4" /> : null} Variantlarni saqlash
              </Button>
            </div>
          )}
        </div>
      )}
      {!locked && selected.size > 0 && !canDelete(selected.size) && <p className="mt-1 text-xs text-danger">Kamida {MIN_OPTIONS} ta variant qolishi kerak.</p>}
      {!locked && correctRemoved && (
        <p className="mt-2 rounded-lg bg-danger/10 p-2 text-xs text-danger" data-testid="ai-correct-removed">
          To&apos;g&apos;ri javob o&apos;chirildi — yangi to&apos;g&apos;ri javobni tanlang. Tanlanmaguncha {requireCorrect ? "saqlab" : "savolni tasdiqlab"} bo&apos;lmaydi.
        </p>
      )}
      {!locked && dirty && <p className="mt-1 text-xs text-muted-foreground">O&apos;zgarishlar hali saqlanmagan.</p>}
    </div>
  );
}

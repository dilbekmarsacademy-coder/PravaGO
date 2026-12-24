"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { adminFetch } from "@/lib/admin/api";
import { getAiConfigured, translateDraft } from "@/lib/admin/content";
import { showToast } from "@/components/shared/Toast";
import DuplicateWarning from "@/components/admin/DuplicateWarning";
import QuestionEditor from "@/components/admin/question/QuestionEditor";
import { emptyDraft, type QuestionDraft } from "@/components/admin/question/draft";
import { cyrillicToLatin, latinToCyrillic } from "@/lib/i18n/translit";
import { detectUzScript } from "@/lib/i18n/detect-script";
import { PageHeader } from "@/components/admin/ui";

interface ReportDraft {
  language: string;
  text: string;
  options: string[];
  correctIndex: number | null;
}

type ReportScript = "cyrl" | "latn" | "ru";

/**
 * Savolning haqiqiy yozuvi: ruscha — "ru"; o'zbekcha — matn va variantlardagi harflarga qarab
 * (foydalanuvchi tanlagan til boshqa bo'lishi mumkin), aniqlab bo'lmasa — tanlangan til.
 */
function reportScript(r: ReportDraft): ReportScript {
  if (r.language === "ru") return "ru";
  return detectUzScript(r.text, ...r.options) ?? (r.language === "uz-cyrl" ? "cyrl" : "latn");
}

/** Yuborilgan savol matni o'z yozuvida; o'zbekcha bo'lsa ikkinchi yozuv transliteratsiya bilan. */
function texts(script: ReportScript, value: string) {
  if (script === "ru") return { cyrl: "", latn: "", ru: value };
  if (script === "cyrl") return { cyrl: value, latn: cyrillicToLatin(value), ru: "" };
  return { latn: value, cyrl: latinToCyrillic(value), ru: "" };
}

function draftFromReport(r: ReportDraft, script: ReportScript): QuestionDraft {
  const base = emptyDraft();
  return {
    ...base,
    text: texts(script, r.text),
    options: r.options.map((o) => ({ text: texts(script, o) })),
    correctIndex: r.correctIndex,
  };
}

export default function AdminNewQuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [ai, setAi] = useState(false);
  // "Imtihonda tushgan savol"dan ochilgan bo'lsa (?report=<id>) — qoralama shundan to'ldiriladi.
  const [reportId, setReportId] = useState<string | null>(null);
  const [initial, setInitial] = useState<QuestionDraft | null>(null);
  const [script, setScript] = useState<ReportScript | undefined>(undefined);

  useEffect(() => {
    getAiConfigured().then(setAi);
    const rid = new URLSearchParams(window.location.search).get("report");
    const draft = rid
      ? adminFetch<ReportDraft>(`exam-reports/${rid}`)
          .then((r) => {
            const sc = reportScript(r);
            setScript(sc);
            return draftFromReport(r, sc);
          })
          .catch(() => {
            showToast({ message: "Yuborilgan savol topilmadi — bo'sh shakl ochildi", tone: "danger" });
            return emptyDraft();
          })
      : Promise.resolve(emptyDraft());
    draft.then((d) => {
      setReportId(rid);
      setInitial(d);
    });
  }, []);

  if (!initial) return <p className="text-sm text-muted-foreground">Yuklanmoqda…</p>;

  return (
    <>
      <Link href={`/admin/new-tests/${id}`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-brand">
        <ArrowLeftIcon className="size-4" /> Test
      </Link>
      <PageHeader title="Test qo'shish" subtitle="Rasm → savol → variantlar → to'g'ri javob → kalit so'zlar → ko'rib chiqish" />
      {reportId && (
        <p className="mb-4 rounded-xl border border-gold/40 bg-gold/10 px-4 py-2.5 text-sm" data-testid="draft-from-report">
          Foydalanuvchi yuborgan savoldan to&apos;ldirildi. Matnni tekshiring, kalit so&apos;zlarni belgilang — &quot;Saqlash&quot; bosilmaguncha hech narsa qo&apos;shilmaydi.
        </p>
      )}
      <QuestionEditor
        mode="create"
        initial={initial}
        initialScript={script}
        aiConfigured={ai}
        onTranslate={translateDraft}
        textFooter={(d) => <DuplicateWarning text={d.text.latn || d.text.cyrl} />}
        saveLabel="Saqlash"
        onSave={async (payload, draft) => {
          let body = payload;
          // Ruscha matn bo'lmasa va AI sozlangan bo'lsa — avtomatik tarjima (tekshirilmagan).
          if (ai && !draft.text.ru.trim()) {
            try {
              const ru = await translateDraft(draft);
              body = {
                ...payload,
                text: { ...payload.text, ru: ru.text },
                options: payload.options.map((o, i) => ({ ...o, text: { ...o.text, ru: ru.options[i] ?? "" } })),
                explanation: { ...payload.explanation, ru: ru.explanation },
                ruNeedsReview: true,
              };
            } catch {
              // Tarjimasiz saqlanadi — ruscha matn keyin qo'shiladi.
            }
          }
          const created = await adminFetch<{ id: string }>(`collections/${id}/questions`, { json: { ...body, ruNeedsReview: body.ruNeedsReview || !body.text.ru } });
          if (reportId) {
            await adminFetch(`exam-reports/${reportId}`, { method: "PATCH", json: { status: "added", questionId: created.id } }).catch(() =>
              showToast({ message: "Savol qo'shildi, lekin yuborilgan savol holati yangilanmadi", tone: "danger" }),
            );
          }
          showToast({ message: "Savol qo'shildi", tone: "success" });
          router.push(`/admin/new-tests/${id}`);
        }}
      />
    </>
  );
}

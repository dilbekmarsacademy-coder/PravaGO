"use client";

// Admin: "Imtihon topshirish" sozlamalari. O'zgarish faqat yangi urinishlarga ta'sir qiladi
// (boshlangan urinish o'z savollar soni, vaqti va o'tish chegarasini saqlaydi).

import { useEffect, useState, type FormEvent } from "react";
import { adminFetch, AdminApiError } from "@/lib/admin/api";
import { Button } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";
import { Field, PageHeader, Panel, TextInput } from "@/components/admin/ui";

interface Settings {
  questions: number;
  minutes: number;
  freeAttempts: number;
  passCorrect: number;
}

const FIELDS: { key: keyof Settings; label: string; hint: string; min: number; max: number }[] = [
  { key: "questions", label: "Savollar soni", hint: "5–100; biletlardan tasodifiy, takrorsiz", min: 5, max: 100 },
  { key: "minutes", label: "Vaqt (daqiqa)", hint: "5–180", min: 5, max: 180 },
  { key: "passCorrect", label: "O'tish uchun to'g'ri javoblar", hint: "Savollar sonidan oshmasin", min: 1, max: 100 },
  { key: "freeAttempts", label: "Obunasizlarga bepul urinishlar", hint: "0–10; obunachi va markaz o'quvchisi — cheksiz", min: 0, max: 10 },
];

export default function AdminMockExamPage() {
  const [form, setForm] = useState<Record<keyof Settings, string> | null>(null);
  const [available, setAvailable] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    adminFetch<Settings & { available: number }>("mock-exam/settings")
      .then((s) => (setAvailable(s.available), s))
      .then((s) => setForm({ questions: String(s.questions), minutes: String(s.minutes), passCorrect: String(s.passCorrect), freeAttempts: String(s.freeAttempts) }))
      .catch((err) => setError(err instanceof AdminApiError ? err.message : "Yuklab bo'lmadi"));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError(null);
    const values = Object.fromEntries(FIELDS.map((f) => [f.key, Number(form[f.key])])) as unknown as Settings;
    for (const f of FIELDS) {
      const v = values[f.key];
      if (!Number.isInteger(v) || v < f.min || v > f.max) return setError(`${f.label}: ${f.min}–${f.max} oralig'ida butun son`);
    }
    if (values.passCorrect > values.questions) return setError("O'tish chegarasi savollar sonidan oshmasligi kerak");
    setBusy(true);
    try {
      await adminFetch("mock-exam/settings", { method: "PUT", json: values });
      showToast({ message: "Saqlandi. Yangi urinishlarga qo'llanadi.", tone: "success" });
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Xatolik");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Imtihon topshirish" subtitle="Sinov imtihoni sozlamalari (kabinet → Imtihon topshirish)" />
      <Panel title="Sozlamalar">
        {!form && !error && <p className="text-sm text-muted-foreground">Yuklanmoqda…</p>}
        {available !== null && (
          <p className="mb-4 text-sm text-foreground" data-testid="admin-mock-exam-available">
            Biletlardagi takrorsiz savollar: <b className="font-mono">{available}</b>
            <span className="block text-xs text-muted-foreground">
              Takror — matni, variantlari va rasmi bir xil savol (matni bir xil, rasmi boshqa — alohida). Savollar soni bundan oshsa, imtihon boshlanmaydi.
            </span>
          </p>
        )}
        {form && available !== null && Number(form.questions) > available && (
          <p className="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground" role="alert">
            Savollar soni ({form.questions}) takrorsiz savollardan ({available}) ko&apos;p — o&apos;quvchilar imtihonni boshlay olmaydi.
          </p>
        )}
        {form && (
          <form onSubmit={submit} className="grid max-w-xl gap-4 sm:grid-cols-2" data-testid="admin-mock-exam-form">
            {FIELDS.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                <TextInput type="number" inputMode="numeric" min={f.min} max={f.max} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} name={f.key} />
              </Field>
            ))}
            <p className="text-xs text-muted-foreground sm:col-span-2">Boshlangan urinishlar o&apos;z sozlamalarini saqlaydi; o&apos;zgarish tarixga yoziladi.</p>
            {error && <p className="text-sm text-danger sm:col-span-2">{error}</p>}
            <Button type="submit" disabled={busy} className="self-start">
              Saqlash
            </Button>
          </form>
        )}
        {!form && error && <p className="text-sm text-danger">{error}</p>}
      </Panel>
    </>
  );
}

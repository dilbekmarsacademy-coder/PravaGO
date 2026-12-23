"use client";

// Oddiy (o'zi ro'yxatdan o'tgan) foydalanuvchiga vaqtinchalik parol (v2).
// Parol serverda yaratiladi va faqat shu oynada bir marta ko'rinadi.

import { useState } from "react";
import { EyeIcon, EyeOffIcon, TriangleAlertIcon } from "lucide-react";
import { adminFetch, AdminApiError } from "@/lib/admin/api";
import { formatPhone } from "@/lib/admin/format";
import { Button } from "@/components/shared/Button";
import { Spinner } from "@/components/admin/ui";
import { AdminDialog, CopyButton } from "./StudentDialogs";

export function TempPasswordDialog({
  user,
  onClose,
  onDone,
}: {
  user: { id: string; name: string; phone: string | null } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [password, setPassword] = useState<string | null>(null);
  // Parol standart yashirin — admin yonida boshqalar bo'lsa ko'rinib qolmasin.
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = user !== null;

  function close() {
    const issued = password !== null;
    setPassword(null);
    setVisible(false);
    setError(null);
    setBusy(false);
    onClose();
    if (issued) onDone();
  }

  async function issue() {
    if (!user || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await adminFetch<{ password: string; sessionsRevoked: number }>(`users/${user.id}/temp-password`, { method: "POST" });
      setPassword(res.password);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Parol berilmadi. Qayta urinib ko'ring.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminDialog
      open={open}
      onOpenChange={(next) => !next && close()}
      title={password ? "Vaqtinchalik parol berildi" : "Vaqtinchalik parol berish"}
      dismissible={password === null}
    >
      {user && !password && (
        <div className="flex flex-col gap-4" data-testid="temp-password-confirm">
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{user.name}</span> ({formatPhone(user.phone)}) uchun yangi vaqtinchalik parol
            yaratiladi. Eski parol ishlamay qoladi va foydalanuvchi <b>barcha qurilmalardan chiqariladi</b>.
          </p>
          <p className="text-sm text-muted-foreground">Parolni berishdan oldin bu haqiqatan akkaunt egasi ekanini tekshiring.</p>
          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={close} disabled={busy}>
              Bekor qilish
            </Button>
            <Button size="sm" onClick={issue} disabled={busy} data-testid="temp-password-issue">
              {busy && <Spinner />}
              Parol berish
            </Button>
          </div>
        </div>
      )}
      {user && password && (
        <div className="flex flex-col gap-4" data-testid="temp-password-result">
          <p className="flex gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm text-foreground">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
            Parol faqat hozir ko&apos;rinadi. Oyna yopilgach uni qayta ko&apos;rib bo&apos;lmaydi — faqat yangisini berish mumkin.
          </p>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
            <span className="min-w-0 break-all font-mono text-lg tracking-wide text-foreground" data-testid="temp-password-value" data-visible={visible}>
              {visible ? password : "•".repeat(password.length)}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setVisible((v) => !v)}
                aria-label={visible ? "Parolni yashirish" : "Parolni ko'rsatish"}
                aria-pressed={visible}
                title={visible ? "Parolni yashirish" : "Parolni ko'rsatish"}
                className="flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                data-testid="temp-password-toggle"
              >
                {visible ? <EyeOffIcon className="size-4" aria-hidden /> : <EyeIcon className="size-4" aria-hidden />}
              </button>
              <CopyButton text={password} label="Parolni nusxalash" />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Parolni faqat akkaunt egasiga bering. U shu parol bilan kirgach, darhol o&apos;zining yangi parolini qo&apos;yishi kerak — ungacha
            kabinet ochilmaydi.
          </p>
          <div className="flex justify-end">
            <Button size="sm" onClick={close} data-testid="temp-password-close">
              Tayyor
            </Button>
          </div>
        </div>
      )}
    </AdminDialog>
  );
}

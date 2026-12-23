"use client";

// Admin bergan vaqtinchalik parol bilan kirilgan: yangi parol qo'yilmaguncha kabinetning
// boshqa bo'limlari ochilmaydi (backend ham 403 PASSWORD_CHANGE_REQUIRED qaytaradi).
// Joriy parol so'ralmaydi — foydalanuvchi uni hozirgina kiritgan.

import { useId, useState, type FormEvent } from "react";
import { KeyRoundIcon } from "lucide-react";
import { Card } from "@/components/shared/Card";
import { Button, buttonClasses } from "@/components/shared/Button";
import { PasswordField, PasswordRules } from "@/components/auth/AuthModal";
import { useLocale } from "@/lib/i18n/useLocale";
import { changePassword } from "@/lib/api/kabinet";
import { ApiError } from "@/lib/api/session";
import { isPasswordValid } from "@/lib/auth/password";
import { showToast } from "@/components/shared/Toast";

export default function ForcePasswordChange({ onDone, onLogout }: { onDone: () => void; onLogout: () => void }) {
  const { t } = useLocale();
  const rulesId = useId();
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ next?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const e: typeof errors = {};
    if (!next) e.next = t.kv2.profile.errors.required;
    else if (!isPasswordValid(next)) e.next = t.kv2.profile.errors.weak;
    if (!confirm) e.confirm = t.kv2.profile.errors.required;
    else if (next && confirm !== next) e.confirm = t.kv2.profile.errors.mismatch;
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setBusy(true);
    try {
      await changePassword(null, next, confirm);
      showToast({ tone: "success", message: t.kv2.forcePassword.done });
      onDone();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      const map: Record<string, typeof errors> = {
        PASSWORD_MISMATCH: { confirm: t.kv2.profile.errors.mismatch },
        PASSWORD_WEAK: { next: t.kv2.profile.errors.weak },
        PASSWORD_SAME: { next: t.kv2.profile.errors.same },
        LOGIN_RATE_LIMITED: { form: t.kv2.profile.errors.rateLimited },
      };
      setErrors((code && map[code]) || { form: t.kv2.profile.errors.generic });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-8">
      <Card className="flex w-full max-w-md flex-col gap-5 p-6 sm:p-8" data-testid="force-password">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-gold/15 text-gold">
            <KeyRoundIcon className="size-6" aria-hidden />
          </span>
          <h1 className="font-display text-lg font-bold text-foreground">{t.kv2.forcePassword.title}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{t.kv2.forcePassword.desc}</p>
        </div>
        <form onSubmit={handleSubmit} noValidate className="grid gap-4" data-testid="force-password-form">
          <input type="text" name="username" autoComplete="username" className="hidden" aria-hidden tabIndex={-1} readOnly value="" />
          <PasswordField id="force-pw-new" label={t.kv2.profile.next} value={next} onChange={setNext} autoComplete="new-password" error={errors.next} describedBy={rulesId} />
          <PasswordRules id={rulesId} password={next} />
          <PasswordField id="force-pw-confirm" label={t.kv2.profile.confirm} value={confirm} onChange={setConfirm} autoComplete="new-password" error={errors.confirm} />
          {errors.form && (
            <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground">
              {errors.form}
            </p>
          )}
          <Button type="submit" disabled={busy} data-testid="force-password-submit">
            {busy ? t.kv2.profile.saving : t.kv2.profile.save}
          </Button>
        </form>
        <button type="button" onClick={onLogout} className={buttonClasses({ variant: "ghost", size: "sm", className: "self-center" })}>
          {t.kabinet.header.logout}
        </button>
      </Card>
    </main>
  );
}

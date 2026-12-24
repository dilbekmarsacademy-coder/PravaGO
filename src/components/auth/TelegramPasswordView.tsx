"use client";

// Bot havolasi bilan parol o'rnatish. Sahifa ochilganda havola faqat TEKSHIRILADI
// (sarflanmaydi); parol saqlanganda sarflanadi va kabinet ochiladi.

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRoundIcon, LinkIcon } from "lucide-react";
import { TELEGRAM_BOT_URL } from "@/config/business";
import { completeTelegramLink, inspectTelegramLink, type TelegramLinkInfo } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/session";
import { isPasswordValid } from "@/lib/auth/password";
import { useLocale } from "@/lib/i18n/useLocale";
import { Button, buttonClasses } from "@/components/shared/Button";
import { PasswordField, PasswordRules } from "@/components/auth/AuthModal";
import { Logo } from "@/components/shared/Logo";

type State = { kind: "checking" } | { kind: "invalid" } | { kind: "ready"; info: TelegramLinkInfo };

export default function TelegramPasswordView() {
  const { t } = useLocale();
  const L = t.tgLink;
  const router = useRouter();
  const rulesId = useId();
  const token = useRef<string | null>(null);
  const [state, setState] = useState<State>({ kind: "checking" });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Token xotirada qoladi, manzildan esa darhol olib tashlanadi (tarixda ham qolmaydi).
    // Effekt ikki marta ishlasa ham (StrictMode) birinchi o'qilgan token yo'qolmaydi.
    const t0 = token.current ?? new URLSearchParams(window.location.hash.slice(1)).get("t");
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
    token.current = t0;
    if (!t0) return setState({ kind: "invalid" });
    inspectTelegramLink(t0)
      .then((info) => setState({ kind: "ready", info }))
      .catch(() => setState({ kind: "invalid" }));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!password) next.password = L.errors.required;
    else if (!isPasswordValid(password)) next.password = L.errors.weak;
    if (!confirm) next.confirm = L.errors.required;
    else if (password && confirm !== password) next.confirm = L.errors.mismatch;
    setErrors(next);
    if (Object.keys(next).length || !token.current) return;
    setBusy(true);
    try {
      await completeTelegramLink(token.current, password, confirm);
      token.current = null;
      router.replace("/kabinet");
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      if (code === "LINK_INVALID") return setState({ kind: "invalid" });
      const map: Record<string, typeof errors> = {
        PASSWORD_WEAK: { password: L.errors.weak },
        PASSWORD_MISMATCH: { confirm: L.errors.mismatch },
        PHONE_TAKEN: { form: L.errors.taken },
        ACCOUNT_RESTRICTED: { form: L.errors.restricted },
      };
      setErrors((code && map[code]) || { form: L.errors.generic });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10" data-testid="tg-password-page">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <Logo className="mb-6 h-8 w-auto" />
        {state.kind === "checking" && <p className="text-sm text-muted-foreground" role="status">{L.checking}</p>}
        {state.kind === "invalid" && (
          <div data-testid="tg-link-invalid">
            <LinkIcon className="size-8 text-danger" aria-hidden />
            <h1 className="mt-3 font-display text-xl font-bold text-foreground">{L.invalidTitle}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{L.invalidDesc}</p>
            <a href={TELEGRAM_BOT_URL} rel="noreferrer" className={buttonClasses({ className: "mt-5" })}>{L.openBot}</a>
          </div>
        )}
        {state.kind === "ready" && (
          <form onSubmit={submit} noValidate className="grid gap-4" data-testid="tg-password-form">
            <div>
              <KeyRoundIcon className="size-7 text-gold" aria-hidden />
              <h1 className="mt-2 font-display text-xl font-bold text-foreground">{state.info.purpose === "reset" ? L.titleReset : L.titleRegister}</h1>
              {state.info.firstName && <p className="mt-1 text-sm font-semibold text-foreground">{L.hello(state.info.firstName)}</p>}
              <p className="mt-1 text-sm text-muted-foreground">{L.desc}</p>
            </div>
            <input type="text" name="username" autoComplete="username" className="hidden" aria-hidden tabIndex={-1} readOnly value="" />
            <PasswordField id="tg-pw" label={L.password} value={password} onChange={setPassword} autoComplete="new-password" error={errors.password} describedBy={rulesId} />
            <PasswordRules id={rulesId} password={password} />
            <PasswordField id="tg-pw2" label={L.confirm} value={confirm} onChange={setConfirm} autoComplete="new-password" error={errors.confirm} />
            {errors.form && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground" data-testid="tg-password-error">{errors.form}</p>}
            <Button type="submit" disabled={busy} data-testid="tg-password-submit">{busy ? L.saving : L.save}</Button>
          </form>
        )}
      </div>
    </main>
  );
}

"use client";

// Telefon + parol bilan kirish oynasi (v2): kirish, ro'yxatdan o'tish, parolni tiklash.
// Bitta Dialog ichida uch holat; telefon raqami holatlar orasida saqlanadi
// (masalan, band raqam → "Akkauntga kirish" raqam bilan to'ldirilgan holda ochiladi).

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  Loader2Icon,
  ShieldAlertIcon,
  SwordsIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { TelegramIcon } from "@/components/shared/TelegramIcon";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";
import { extractDigits, formatPhoneDigits, isPhoneComplete, toE164 } from "@/lib/auth/phone";
import { PASSWORD_MAX_LENGTH, PASSWORD_RULES, isPasswordValid, passwordChecks, type PasswordRule } from "@/lib/auth/password";
import { passwordLogin, passwordRegister } from "@/lib/api/auth";
import { ApiError, type KickReason } from "@/lib/api/session";
import { syncAccount } from "@/lib/registration-store";
import { PASSWORD_HELP_ADMIN_URL, TELEGRAM_BOT_REGISTER_URL, TELEGRAM_BOT_RESET_URL } from "@/config/business";
import { TELEGRAM_BOT_ENABLED } from "@/config/features";
import { botRegisterUrl, readReferralCode } from "@/lib/referral";
import type { ExamStatus } from "@/components/home/types";

export type AuthMode = "login" | "register" | "forgot";

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  /** Bosh sahifadagi toifa kartasidan tanlangan imtihon holati. */
  examStatus?: ExamStatus | null;
  /** Sessiya bekor qilingani sababli chiqarilgan — kirish oynasida izoh. */
  notice?: KickReason | null;
}

const NAME = /^[\p{L}][\p{L}\s'ʻʼ‘’`-]*$/u;
const PRIMARY_BUTTON =
  "glow-orange-hover h-auto w-full rounded-full border-0 bg-gradient-to-r from-neon-orange to-neon-orange-2 px-6 py-3 text-base font-bold text-on-orange hover:from-neon-orange hover:to-neon-orange-2";
const LINK_BUTTON =
  "rounded font-semibold text-gold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export default function AuthModal({ open, onOpenChange, mode, onModeChange, examStatus, notice }: AuthModalProps) {
  const { t } = useLocale();
  const [phoneDigits, setPhoneDigits] = useState("");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-md gap-0 overflow-y-auto rounded-2xl border border-border bg-popover p-0 text-card-foreground shadow-[0_25px_70px_-20px_rgba(0,0,0,0.75)] sm:max-w-md"
        data-testid="auth-modal"
        data-mode={mode}
      >
        <DialogClose
          render={
            <button
              type="button"
              className="absolute top-4 right-4 z-10 flex size-9 items-center justify-center rounded-full border border-border bg-background/60 text-muted-foreground transition-colors hover:border-neon-orange/50 hover:text-neon-orange focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            />
          }
        >
          <XIcon className="size-4" aria-hidden />
          <span className="sr-only">{t.auth.close}</span>
        </DialogClose>

        {mode === "login" && (
          <LoginForm phoneDigits={phoneDigits} setPhoneDigits={setPhoneDigits} notice={notice} onModeChange={onModeChange} />
        )}
        {mode === "register" && (
          <RegisterForm
            phoneDigits={phoneDigits}
            setPhoneDigits={setPhoneDigits}
            initialStatus={examStatus ?? null}
            onModeChange={onModeChange}
          />
        )}
        {mode === "forgot" && <ForgotPanel onModeChange={onModeChange} />}
      </DialogContent>
    </Dialog>
  );
}

// ——— Umumiy qismlar ———

function Heading({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="pr-10">
      <DialogTitle className="font-display text-xl font-bold text-foreground sm:text-2xl">{title}</DialogTitle>
      <DialogDescription className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{desc}</DialogDescription>
    </div>
  );
}

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="text-sm text-destructive">
      {children}
    </p>
  );
}

function FormAlert({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div role="alert" data-testid={testId} className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
      {children}
    </div>
  );
}

function PhoneField({
  id,
  digits,
  onChange,
  error,
  inputRef,
}: {
  id: string;
  digits: string;
  onChange: (digits: string) => void;
  error?: string | null;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const { t } = useLocale();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-foreground/90">
        {t.auth.phone}
      </Label>
      <Input
        ref={inputRef}
        id={id}
        name="phone"
        type="tel"
        value={formatPhoneDigits(digits)}
        onChange={(e) => onChange(extractDigits(e.target.value))}
        placeholder="+998 90 123 45 67"
        inputMode="tel"
        autoComplete="tel"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        data-testid={`${id}`}
        className="h-11 font-mono text-base"
      />
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

/** Parol talablari ro'yxati (ro'yxatdan o'tish va profildagi parol almashtirish). */
export function PasswordRules({ id, password }: { id: string; password: string }) {
  const { t } = useLocale();
  const checks = passwordChecks(password);
  return (
    <div id={id} className="rounded-xl bg-foreground/[0.04] px-3 py-2.5">
      <p className="mb-1.5 text-xs font-semibold text-foreground/80">{t.auth.rulesTitle}</p>
      <ul className="grid gap-1 text-sm sm:grid-cols-2" data-testid="auth-password-rules">
        {PASSWORD_RULES.map((rule) => (
          <li key={rule} data-met={checks[rule]} className={cn("flex items-center gap-1.5", checks[rule] ? "text-success" : "text-muted-foreground")}>
            <span
              aria-hidden
              className={cn(
                "flex size-4 shrink-0 items-center justify-center rounded-full border",
                checks[rule] ? "border-success bg-success text-white" : "border-muted-foreground/50",
              )}
            >
              {checks[rule] && <CheckIcon className="size-3" strokeWidth={3} />}
            </span>
            {t.auth[RULE_LABEL[rule]]}
            <span className="sr-only">— {checks[rule] ? t.auth.ruleMet : t.auth.ruleUnmet}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
  describedBy,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  error?: string | null;
  describedBy?: string;
}) {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-error`;
  const described = [error ? errorId : null, describedBy].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-foreground/90">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={PASSWORD_MAX_LENGTH}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          data-testid={id}
          className="h-11 pr-12 font-mono text-base"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t.auth.hidePassword : t.auth.showPassword}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {visible ? <EyeOffIcon className="size-4" aria-hidden /> : <EyeIcon className="size-4" aria-hidden />}
        </button>
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

function errorMessage(err: unknown, t: ReturnType<typeof useLocale>["t"], context: "login" | "register"): string {
  if (!(err instanceof ApiError)) return t.auth.errNetwork;
  if (err.status === 429) return context === "login" ? t.auth.errRateLimited : t.auth.errRegisterRateLimited;
  if (err.code === "ACCOUNT_INACTIVE") return t.auth.errInactive;
  if (err.code === "INVALID_CREDENTIALS" || (context === "login" && (err.status === 401 || err.status === 400))) return t.auth.errInvalidCredentials;
  if (err.code === "PHONE_INVALID") return t.auth.errPhoneIncomplete;
  if (err.code === "PASSWORD_WEAK") return t.auth.errPasswordWeak;
  if (err.code === "PASSWORD_MISMATCH") return t.auth.errPasswordMismatch;
  return t.auth.errServer;
}

/** Muvaffaqiyatli kirish/ro'yxatdan keyin: profil serverdan olinadi va kabinet ochiladi. */
function useEnterKabinet() {
  const router = useRouter();
  return async () => {
    await syncAccount().catch(() => undefined);
    router.push("/kabinet");
  };
}

// ——— Kirish ———

function LoginForm({
  phoneDigits,
  setPhoneDigits,
  notice,
  onModeChange,
}: {
  phoneDigits: string;
  setPhoneDigits: (digits: string) => void;
  notice?: KickReason | null;
  onModeChange: (mode: AuthMode) => void;
}) {
  const { t } = useLocale();
  const enter = useEnterKabinet();
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ phone?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Fokus telefon maydonida (yopish tugmasida emas) — /?kirish havolasi ham shu yerga tushadi.
  // Raqam oldindan to'ldirilgan (band raqamdan o'tilgan) — darhol parolga.
  useEffect(() => {
    const target = isPhoneComplete(phoneDigits) && !notice ? "login-password" : "login-phone";
    // Dialog o'z boshlang'ich fokusini (ochilish animatsiyasidan keyin) qo'ygandan so'ng.
    const focus = () => document.getElementById(target)?.focus();
    const raf = requestAnimationFrame(focus);
    const late = window.setTimeout(() => {
      if (document.activeElement?.id !== target) focus();
    }, 250);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(late);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const noticeText = notice
    ? notice === "SESSION_REPLACED"
      ? t.auth.kickedReplaced
      : notice === "ACCOUNT_INACTIVE"
        ? t.auth.kickedInactive
        : t.auth.kickedRevoked
    : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const next: typeof errors = {};
    if (!isPhoneComplete(phoneDigits)) next.phone = t.auth.errPhoneIncomplete;
    if (!password) next.password = t.auth.errPasswordRequired;
    setErrors(next);
    setFormError(null);
    if (next.phone || next.password) {
      document.getElementById(next.phone ? "login-phone" : "login-password")?.focus();
      return;
    }
    setBusy(true);
    try {
      await passwordLogin(toE164(phoneDigits), password);
      setPassword("");
      await enter();
    } catch (err) {
      setFormError(errorMessage(err, t, "login"));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-6 sm:p-8" noValidate aria-busy={busy}>
      <Heading title={t.auth.loginTitle} desc={t.auth.loginDesc} />

      {noticeText && (
        <p role="status" data-testid="auth-kicked" className="flex gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm leading-snug text-foreground">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          {noticeText}
        </p>
      )}

      <PhoneField id="login-phone" digits={phoneDigits} onChange={setPhoneDigits} error={errors.phone} />
      <PasswordField
        id="login-password"
        label={t.auth.password}
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        error={errors.password}
      />

      <button type="button" onClick={() => onModeChange("forgot")} className={cn(LINK_BUTTON, "self-start text-sm")} data-testid="auth-forgot">
        {t.auth.forgot}
      </button>

      {formError && <FormAlert testId="auth-login-error">{formError}</FormAlert>}

      <Button type="submit" disabled={busy} className={PRIMARY_BUTTON} data-testid="auth-login-submit">
        {busy && <Loader2Icon className="size-4 animate-spin" aria-hidden />}
        {busy ? t.auth.loginSubmitting : t.auth.loginSubmit}
      </Button>

      <p className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
        {t.auth.noAccount}{" "}
        <button type="button" onClick={() => onModeChange("register")} className={LINK_BUTTON} data-testid="auth-to-register">
          {t.auth.toRegister}
        </button>
      </p>
    </form>
  );
}

// ——— Ro'yxatdan o'tish ———

const RULE_LABEL: Record<PasswordRule, "ruleLength" | "ruleUpper" | "ruleLower" | "ruleDigit"> = {
  length: "ruleLength",
  upper: "ruleUpper",
  lower: "ruleLower",
  digit: "ruleDigit",
};

type RegisterErrors = Partial<Record<"firstName" | "lastName" | "phone" | "password" | "passwordConfirm" | "examStatus" | "consent", string>>;

function RegisterForm({
  phoneDigits,
  setPhoneDigits,
  initialStatus,
  onModeChange,
}: {
  phoneDigits: string;
  setPhoneDigits: (digits: string) => void;
  initialStatus: ExamStatus | null;
  onModeChange: (mode: AuthMode) => void;
}) {
  const { t, locale } = useLocale();
  const enter = useEnterKabinet();
  const rulesId = useId();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [examStatus, setExamStatus] = useState<ExamStatus | null>(initialStatus);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [phoneTaken, setPhoneTaken] = useState(false);
  const [busy, setBusy] = useState(false);

  const takenLoginRef = useRef<HTMLButtonElement>(null);

  // Band raqam: xabar ko'rinsin va ekran o'quvchi o'qisin — fokus "Akkauntga kirish" tugmasiga.
  useEffect(() => {
    if (phoneTaken) takenLoginRef.current?.focus();
  }, [phoneTaken]);

  function validate(): RegisterErrors {
    const next: RegisterErrors = {};
    // Bo'sh — "kiriting"; "harflar bilan" faqat noto'g'ri belgi yozilganda.
    if (!firstName.trim()) next.firstName = t.auth.errFirstNameEmpty;
    else if (!NAME.test(firstName.trim())) next.firstName = t.auth.errFirstName;
    if (!lastName.trim()) next.lastName = t.auth.errLastNameEmpty;
    else if (!NAME.test(lastName.trim())) next.lastName = t.auth.errLastName;
    if (!isPhoneComplete(phoneDigits)) next.phone = t.auth.errPhoneIncomplete;
    if (!isPasswordValid(password)) next.password = t.auth.errPasswordWeak;
    if (password !== passwordConfirm) next.passwordConfirm = t.auth.errPasswordMismatch;
    if (!examStatus) next.examStatus = t.auth.errExamStatus;
    if (!consent) next.consent = t.auth.errConsent;
    return next;
  }

  const FIELD_IDS: Record<keyof RegisterErrors, string> = {
    firstName: "register-first-name",
    lastName: "register-last-name",
    phone: "register-phone",
    password: "register-password",
    passwordConfirm: "register-password-confirm",
    examStatus: "register-status-first-time",
    consent: "register-consent",
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const next = validate();
    setErrors(next);
    setFormError(null);
    setPhoneTaken(false);
    const first = (Object.keys(FIELD_IDS) as (keyof RegisterErrors)[]).find((key) => next[key]);
    if (first) {
      document.getElementById(FIELD_IDS[first])?.focus();
      return;
    }
    setBusy(true);
    try {
      await passwordRegister({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: toE164(phoneDigits),
        password,
        passwordConfirm,
        examStatus: examStatus as ExamStatus,
        consent: true,
        preferredLanguage: locale,
      });
      setPassword("");
      setPasswordConfirm("");
      await enter();
    } catch (err) {
      if (err instanceof ApiError && err.code === "PHONE_TAKEN") setPhoneTaken(true);
      else setFormError(errorMessage(err, t, "register"));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-6 sm:p-8" noValidate aria-busy={busy}>
      <Heading title={t.auth.registerTitle} desc={t.auth.registerDesc} />

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id="register-first-name" label={t.auth.firstName} placeholder={t.auth.firstNamePlaceholder} value={firstName} onChange={setFirstName} autoComplete="given-name" error={errors.firstName} />
        <TextField id="register-last-name" label={t.auth.lastName} placeholder={t.auth.lastNamePlaceholder} value={lastName} onChange={setLastName} autoComplete="family-name" error={errors.lastName} />
      </div>

      <PhoneField
        id="register-phone"
        digits={phoneDigits}
        onChange={(digits) => {
          setPhoneDigits(digits);
          setPhoneTaken(false);
        }}
        error={errors.phone}
      />

      {phoneTaken && (
        <div role="alert" data-testid="auth-phone-taken" className="flex flex-col gap-2 rounded-xl border border-gold/40 bg-gold/10 px-3 py-3 text-sm text-foreground">
          <span>{t.auth.phoneTakenMessage}</span>
          <button
            ref={takenLoginRef}
            type="button"
            onClick={() => onModeChange("login")}
            data-testid="auth-phone-taken-login"
            className="self-start rounded-full border border-gold/60 px-4 py-1.5 font-semibold text-gold transition-colors hover:bg-gold/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {t.auth.phoneTakenAction}
          </button>
        </div>
      )}

      <PasswordField
        id="register-password"
        label={t.auth.password}
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        error={errors.password}
        describedBy={rulesId}
      />

      <PasswordRules id={rulesId} password={password} />

      <PasswordField
        id="register-password-confirm"
        label={t.auth.passwordConfirm}
        value={passwordConfirm}
        onChange={setPasswordConfirm}
        autoComplete="new-password"
        error={errors.passwordConfirm}
      />
      {!errors.passwordConfirm && passwordConfirm.length > 0 && (
        <p aria-live="polite" className={cn("-mt-2 text-sm", password === passwordConfirm ? "text-success" : "text-muted-foreground")}>
          {password === passwordConfirm ? t.auth.confirmMatch : t.auth.confirmMismatch}
        </p>
      )}

      <p className="flex gap-2 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2.5 text-sm leading-snug text-foreground" data-testid="auth-secret-warning">
        <ShieldAlertIcon className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
        {t.auth.secretWarning}
      </p>

      <p className="flex gap-2 text-sm leading-snug text-muted-foreground" data-testid="auth-leaderboard-note">
        <SwordsIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t.community.battle.registerNote}
      </p>

      <fieldset className="flex flex-col gap-2" aria-describedby={errors.examStatus ? "register-status-error" : undefined}>
        <legend className="mb-1 text-sm font-medium text-foreground/90">{t.auth.examStatus}</legend>
        {t.examStatusOptions.map((option) => {
          const id = `register-status-${option.value}`;
          const checked = examStatus === option.value;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                checked ? "border-neon-orange bg-neon-orange/10" : "border-border hover:border-foreground/30",
              )}
            >
              <input
                id={id}
                type="radio"
                name="examStatus"
                value={option.value}
                checked={checked}
                onChange={() => setExamStatus(option.value)}
                className="mt-1 size-4 shrink-0 accent-[var(--neon-orange)]"
              />
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-foreground">{option.title}</span>
                <span className="text-xs text-muted-foreground">{option.desc}</span>
              </span>
            </label>
          );
        })}
        {errors.examStatus && <FieldError id="register-status-error">{errors.examStatus}</FieldError>}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="register-consent" className="flex cursor-pointer items-start gap-3 text-sm text-foreground/90">
          <input
            id="register-consent"
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? "register-consent-error" : undefined}
            data-testid="register-consent"
            className="mt-0.5 size-4 shrink-0 accent-[var(--neon-orange)]"
          />
          <span>
            {t.auth.consentPre}
            <Link href="/oferta" target="_blank" className="font-semibold text-neon-orange underline-offset-2 hover:underline">
              {t.auth.consentOffer}
            </Link>
            {t.auth.consentMid}
            <Link href="/maxfiylik" target="_blank" className="font-semibold text-neon-orange underline-offset-2 hover:underline">
              {t.auth.consentPrivacy}
            </Link>
            {t.auth.consentPost}
          </span>
        </label>
        {errors.consent && <FieldError id="register-consent-error">{errors.consent}</FieldError>}
      </div>

      {formError && <FormAlert testId="auth-register-error">{formError}</FormAlert>}

      <Button type="submit" disabled={busy} className={PRIMARY_BUTTON} data-testid="auth-register-submit">
        {busy && <Loader2Icon className="size-4 animate-spin" aria-hidden />}
        {busy ? t.auth.registerSubmitting : t.auth.registerSubmit}
      </Button>

      {TELEGRAM_BOT_ENABLED && (
        <a
          href={botRegisterUrl(TELEGRAM_BOT_REGISTER_URL, readReferralCode())}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="auth-bot-register"
          className="inline-flex items-center justify-center gap-2 rounded-full border border-gold/50 px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-gold hover:text-gold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <TelegramIcon className="size-4 text-gold" />
          {t.auth.botRegister}
          <span className="sr-only">{t.auth.opensInNewTab}</span>
        </a>
      )}

      <p className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
        {t.auth.haveAccount}{" "}
        <button type="button" onClick={() => onModeChange("login")} className={LINK_BUTTON} data-testid="auth-to-login">
          {t.auth.toLogin}
        </button>
      </p>
    </form>
  );
}

function TextField({
  id,
  label,
  placeholder,
  value,
  onChange,
  autoComplete,
  error,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
}) {
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-foreground/90">
        {label}
      </Label>
      <Input
        id={id}
        name={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        maxLength={60}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        data-testid={id}
        className="h-11 text-base"
      />
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

// ——— Parolni tiklash ———

function ForgotPanel({ onModeChange }: { onModeChange: (mode: AuthMode) => void }) {
  const { t } = useLocale();
  const focusRing = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
  const secondary = cn("inline-flex items-center justify-center gap-2 rounded-full border border-gold/50 px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-gold hover:text-gold", focusRing);
  return (
    <div className="flex flex-col gap-4 p-6 sm:p-8" data-testid="auth-forgot-panel">
      <Heading title={t.auth.forgotTitle} desc={TELEGRAM_BOT_ENABLED ? t.auth.forgotDesc : t.auth.forgotDescAdminOnly} />
      {/* Bot yoqilgan — Telegram bot asosiy usul, admin ikkinchi; o'chiq — faqat admin. */}
      {TELEGRAM_BOT_ENABLED && (
        <a
          href={TELEGRAM_BOT_RESET_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="auth-bot-reset"
          className={cn(PRIMARY_BUTTON, "inline-flex items-center justify-center gap-2", focusRing)}
        >
          <TelegramIcon className="size-4" />
          {t.auth.telegramReset}
          <span className="sr-only">{t.auth.opensInNewTab}</span>
        </a>
      )}
      {TELEGRAM_BOT_ENABLED && <p className="text-sm text-muted-foreground">{t.auth.forgotBotDesc}</p>}
      <a
        href={PASSWORD_HELP_ADMIN_URL}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="auth-contact-admin"
        className={TELEGRAM_BOT_ENABLED ? secondary : cn(PRIMARY_BUTTON, "inline-flex items-center justify-center gap-2", focusRing)}
      >
        <TelegramIcon className={cn("size-4", TELEGRAM_BOT_ENABLED && "text-gold")} />
        {t.auth.contactAdmin}
        <span className="sr-only">{t.auth.opensInNewTab}</span>
      </a>
      <button type="button" onClick={() => onModeChange("login")} className={cn(LINK_BUTTON, "self-center text-sm")} data-testid="auth-back-to-login">
        {t.auth.backToLogin}
      </button>
    </div>
  );
}

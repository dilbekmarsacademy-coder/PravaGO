"use client";

// Profil: ism, familiya, telefon, imtihon holati, obuna (faqat o'qiladi); faol
// seanslar va boshqa seansni yopish; o'z parolini eski parol bilan almashtirish.
// Avatar va "Reytingda ko'rinmaslik" — AvatarSettings.

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { KeyRoundIcon, LaptopIcon, ShieldCheckIcon, SmartphoneIcon } from "lucide-react";
import { useLocale } from "@/lib/i18n/useLocale";
import { formatDateTime } from "@/lib/test/timer";
import { formatPhone } from "@/lib/phone";
import { isPasswordValid } from "@/lib/auth/password";
import { ApiError } from "@/lib/api/session";
import { changePassword, getKabinetProfile, listSessions, revokeSession, type KabinetProfile, type SessionItem } from "@/lib/api/kabinet";
import { showToast } from "@/components/shared/Toast";
import { Button } from "@/components/shared/Button";
import { PasswordField, PasswordRules } from "@/components/auth/AuthModal";
import AvatarSettings from "@/components/kabinet/v2/AvatarSettings";

export default function ProfilPage() {
  const { t } = useLocale();
  const [profile, setProfile] = useState<KabinetProfile | null>(null);
  const [error, setError] = useState(false);
  const [sessions, setSessions] = useState<SessionItem[] | null>(null);
  // Davomiylik ro'yxat yuklangan paytdagi vaqtga nisbatan (render toza bo'lishi uchun).
  const [now, setNow] = useState(0);

  const loadSessions = useCallback(() => {
    listSessions()
      .then((rows) => {
        setNow(Date.now());
        setSessions(rows);
      })
      .catch(() => setSessions([]));
  }, []);

  useEffect(() => {
    getKabinetProfile().then(setProfile).catch(() => setError(true));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSessions();
  }, [loadSessions]);

  async function handleRevoke(id: string) {
    try {
      await revokeSession(id);
      showToast({ tone: "success", message: t.kv2.profile.revoked });
      loadSessions();
    } catch {
      showToast({ tone: "danger", message: t.kv2.profile.revokeError });
    }
  }

  const examLabel = profile?.examStatus ? t.examStatusOptions.find((o) => o.value === profile.examStatus)?.title : null;
  const sub = profile?.subscription;
  const phone = profile?.phone ? formatPhone(profile.phone) : null;

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">{t.kv2.profile.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.kv2.profile.desc}</p>
      </header>

      <AvatarSettings />

      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" data-testid="profile-info">
        {error && <p className="text-sm text-muted-foreground">{t.kv2.profile.loadError}</p>}
        {!profile && !error && <div className="skeleton-shimmer h-40 rounded-xl" aria-hidden />}
        {profile && (
          <>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label={t.kv2.profile.firstName} value={profile.firstName} testId="profile-first-name" />
              <Field label={t.kv2.profile.lastName} value={profile.lastName} testId="profile-last-name" />
              <Field label={t.kv2.profile.phone} value={phone} testId="profile-phone" />
              <Field label={t.kv2.profile.examStatus} value={examLabel ?? null} testId="profile-exam-status" />
              <Field label={t.kv2.profile.subscription} value={sub ? t.kv2.profile.statuses[sub.status] : null} testId="profile-subscription" />
              <Field
                label={t.kv2.profile.expires}
                value={sub?.unlimited ? t.kv2.profile.unlimited : sub?.expiresAt ? formatDateTime(sub.expiresAt).split(",")[0] : null}
                testId="profile-expires"
              />
            </dl>
            <p className="mt-5 border-t border-border pt-4 text-xs text-muted-foreground">{t.kv2.profile.readOnly}</p>
          </>
        )}
      </section>

      <section aria-labelledby="sessions-title" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon className="size-5 text-neon-orange" aria-hidden />
          <h2 id="sessions-title" className="font-display font-bold text-foreground">{t.kv2.profile.sessions}</h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{t.kv2.profile.sessionsDesc}</p>
        <ul className="mt-4 flex flex-col gap-2" data-testid="session-list">
          {!sessions && <li className="skeleton-shimmer h-14 rounded-xl" aria-hidden />}
          {sessions?.map((s) => {
            const Icon = s.deviceType === "desktop" ? LaptopIcon : SmartphoneIcon;
            const device = s.os ? [s.os, s.browser].filter(Boolean).join(" · ") : t.kv2.profile.unknownDevice;
            const minutes = Math.floor((now - new Date(s.createdAt).getTime()) / 60_000);
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-4 py-3" data-testid="session" data-current={s.current}>
                <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                {/* Telefonda tugma alohida qatorga tushadi — matn siqilmaydi. */}
                <div className="min-w-0 basis-[calc(100%-2rem)] sm:basis-0 sm:flex-1">
                  <p className="text-sm font-semibold text-foreground" data-testid="session-device">
                    {device}
                    {s.current && <span className="ml-2 rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">{t.kv2.profile.thisDevice}</span>}
                  </p>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground" data-testid="session-times">
                    <span>{t.kv2.profile.signedIn(formatDateTime(s.createdAt))}</span>
                    <span>{t.kv2.profile.activeFor(t.kv2.profile.duration(minutes))}</span>
                    <span>{t.kv2.profile.lastSeen(s.current || !s.lastSeenAt ? t.kv2.profile.justNow : formatDateTime(s.lastSeenAt))}</span>
                  </p>
                </div>
                {!s.current && (
                  <Button variant="secondary" size="sm" onClick={() => handleRevoke(s.id)} className="ml-8 sm:ml-0" data-testid="session-revoke">
                    {t.kv2.profile.revoke}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <PasswordChange hasPassword={profile?.hasPassword ?? true} onChanged={loadSessions} />
    </div>
  );
}

function Field({ label, value, testId }: { label: string; value: string | null | undefined; testId: string }) {
  const { t } = useLocale();
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-semibold text-foreground" data-testid={testId}>{value || t.kv2.profile.none}</dd>
    </div>
  );
}

function PasswordChange({ hasPassword, onChanged }: { hasPassword: boolean; onChanged: () => void }) {
  const { t } = useLocale();
  const rulesId = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const e: typeof errors = {};
    if (!current) e.current = t.kv2.profile.errors.required;
    if (!next) e.next = t.kv2.profile.errors.required;
    else if (!isPasswordValid(next)) e.next = t.kv2.profile.errors.weak;
    if (!confirm) e.confirm = t.kv2.profile.errors.required;
    else if (next && confirm !== next) e.confirm = t.kv2.profile.errors.mismatch;
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setBusy(true);
    try {
      const result = await changePassword(current, next, confirm);
      setCurrent("");
      setNext("");
      setConfirm("");
      showToast({ tone: "success", message: t.kv2.profile.changed(result.sessionsRevoked) });
      onChanged();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      const map: Record<string, typeof errors> = {
        CURRENT_PASSWORD_INVALID: { current: t.kv2.profile.errors.currentInvalid },
        PASSWORD_MISMATCH: { confirm: t.kv2.profile.errors.mismatch },
        PASSWORD_WEAK: { next: t.kv2.profile.errors.weak },
        PASSWORD_SAME: { next: t.kv2.profile.errors.same },
        LOGIN_RATE_LIMITED: { form: t.kv2.profile.errors.rateLimited },
        NO_PASSWORD: { form: t.kv2.profile.noPassword },
      };
      setErrors((code && map[code]) || { form: t.kv2.profile.errors.generic });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="password-title" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <KeyRoundIcon className="size-5 text-gold" aria-hidden />
        <h2 id="password-title" className="font-display font-bold text-foreground">{t.kv2.profile.password}</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{hasPassword ? t.kv2.profile.passwordDesc : t.kv2.profile.noPassword}</p>
      {hasPassword && (
        <form onSubmit={handleSubmit} noValidate className="mt-4 grid max-w-lg gap-4" data-testid="password-form">
          <input type="text" name="username" autoComplete="username" className="hidden" aria-hidden tabIndex={-1} readOnly value="" />
          <PasswordField id="pw-current" label={t.kv2.profile.current} value={current} onChange={setCurrent} autoComplete="current-password" error={errors.current} />
          <PasswordField id="pw-new" label={t.kv2.profile.next} value={next} onChange={setNext} autoComplete="new-password" error={errors.next} describedBy={rulesId} />
          <PasswordRules id={rulesId} password={next} />
          <PasswordField id="pw-confirm" label={t.kv2.profile.confirm} value={confirm} onChange={setConfirm} autoComplete="new-password" error={errors.confirm} />
          {errors.form && (
            <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground" data-testid="password-form-error">
              {errors.form}
            </p>
          )}
          <Button type="submit" disabled={busy} className="justify-self-start" data-testid="password-submit">
            {busy ? t.kv2.profile.saving : t.kv2.profile.save}
          </Button>
        </form>
      )}
    </section>
  );
}

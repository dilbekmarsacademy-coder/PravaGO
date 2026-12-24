"use client";

// Profil: avatar (yuklash, almashtirish, o'chirish) va "Reytingda ko'rinmaslik".

import { useRef, useState, type ChangeEvent } from "react";
import { EyeOffIcon, ImageUpIcon, Trash2Icon } from "lucide-react";
import { AVATAR_MAX_BYTES, AVATAR_TYPES, removeAvatar, setLeaderboardHidden, uploadAvatar } from "@/lib/api/community";
import { ApiError } from "@/lib/api/session";
import { useLocale } from "@/lib/i18n/useLocale";
import { Button } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";
import { useKabinet } from "./KabinetContext";
import UserAvatar from "./UserAvatar";

export default function AvatarSettings() {
  const { t } = useLocale();
  const L = t.community.avatar;
  const { me, firstName, lastName, refresh } = useKabinet();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<boolean | null>(null);
  const isHidden = hidden ?? Boolean(me?.leaderboardHidden);
  const url = me?.avatarUrl ?? null;

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    // Oldindan tekshiruv (server baribir haqiqiy turini tekshiradi).
    if (!AVATAR_TYPES.includes(file.type)) return setError(L.errors.type);
    if (file.size > AVATAR_MAX_BYTES) return setError(L.errors.size);
    setBusy(true);
    try {
      await uploadAvatar(file);
      await refresh();
      showToast({ tone: "success", message: L.uploaded });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      const status = err instanceof ApiError ? err.status : undefined;
      setError(code === "AVATAR_BAD_TYPE" ? L.errors.type : code === "AVATAR_TOO_LARGE" || status === 413 ? L.errors.size : code === "AVATAR_BAD_IMAGE" ? L.errors.image : L.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    setBusy(true);
    setError(null);
    try {
      await removeAvatar();
      await refresh();
      showToast({ tone: "success", message: L.removed });
    } catch {
      setError(L.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function toggleHidden() {
    const next = !isHidden;
    setHidden(next);
    try {
      await setLeaderboardHidden(next);
      showToast({ tone: "success", message: L.hideSaved(next) });
      refresh();
    } catch {
      setHidden(!next);
      showToast({ tone: "danger", message: L.errors.generic });
    }
  }

  return (
    <section aria-labelledby="avatar-title" className="rounded-2xl border border-border bg-card p-5 sm:p-6" data-testid="avatar-settings">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <UserAvatar name={`${firstName} ${lastName}`} url={url} className="size-20 text-2xl" testId="profile-avatar" />
        <div className="min-w-0 flex-1">
          <h2 id="avatar-title" className="font-display font-bold text-foreground">{L.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{L.desc}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFile} data-testid="avatar-input" />
            <Button size="sm" disabled={busy} onClick={() => input.current?.click()} data-testid="avatar-upload">
              <ImageUpIcon className="size-4" aria-hidden />
              {busy ? L.uploading : url ? L.replace : L.upload}
            </Button>
            {url && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={onRemove} data-testid="avatar-remove">
                <Trash2Icon className="size-4" aria-hidden /> {L.remove}
              </Button>
            )}
          </div>
          {error && <p role="alert" className="mt-2 text-sm font-medium text-danger" data-testid="avatar-error">{error}</p>}
        </div>
      </div>
      <label className="mt-5 flex cursor-pointer items-start gap-3 border-t border-border pt-4">
        <input type="checkbox" checked={isHidden} onChange={toggleHidden} className="mt-0.5 size-4 accent-[var(--color-gold)]" data-testid="leaderboard-hidden" />
        <span>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><EyeOffIcon className="size-4 text-muted-foreground" aria-hidden />{L.hideTitle}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{L.hideDesc}</span>
        </span>
      </label>
    </section>
  );
}

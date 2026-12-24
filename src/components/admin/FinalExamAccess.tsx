"use client";

// Yakuniy imtihon: admin shaxsan ochadi/yopadi va urinishlarni yangilaydi.
// Hamma tekshiruv backendda; bu yerda faqat holat va tugmalar. Har amalga yangi requestId —
// tugma ikki marta bosilsa ham server bir marta bajaradi.

import { useState } from "react";
import { LockOpenIcon, RefreshCwIcon, ShieldAlertIcon } from "lucide-react";
import { adminFetch } from "@/lib/admin/api";
import { formatDateTime } from "@/lib/admin/format";
import { EXAM_TYPE_LABEL, type FinalExamType } from "@/lib/api/final-exam";
import { Badge } from "@/components/shared/Badge";
import { Button } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";
import { Select } from "@/components/admin/ui";

export interface AdminExamAccess {
  window: { enforced: boolean; open: boolean; opensAt: string | null; closesAt: string | null };
  grant: { id: string; grantedAt: string; expiresAt: string | null; ignoreCourse: boolean; grantedBy: string | null } | null;
  blockers: string[];
  course: { blocked: boolean; remainingTopics: number };
  types: { type: FinalExamType; used: number; max: number; hasActive: boolean }[];
}

export const BLOCKER_LABEL: Record<string, string> = {
  SITE_CLOSED: "Sayt bu foydalanuvchi uchun yopilgan",
  ACCOUNT_BLOCKED: "Akkaunt bloklangan (faol emas)",
  NO_TARIFF: "Tarifi (kursga kirish huquqi) yo'q",
  CENTER_ACCESS_DISABLED: "Markaz o'quvchisining kirishi yopilgan",
};

const DURATIONS = [
  { value: "1d", label: "1 kun" },
  { value: "3d", label: "3 kun" },
  { value: "7d", label: "7 kun" },
  { value: "until_closed", label: "Men yopgunimcha" },
] as const;

const newRequestId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);

export function FinalExamAccess({ userId, userName, access, onChange }: { userId: string; userName: string; access: AdminExamAccess; onChange: () => void }) {
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]["value"]>("1d");
  const [ignoreCourse, setIgnoreCourse] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshTypes, setRefreshTypes] = useState<FinalExamType[]>([]);
  const [confirm, setConfirm] = useState<{ requestId: string } | null>(null);
  const [grantRequest, setGrantRequest] = useState<string | null>(null);

  const blocked = access.blockers.length > 0;
  const courseBlocks = access.course.blocked && !ignoreCourse;

  async function run(path: string, json: Record<string, unknown>, ok: string) {
    setBusy(true);
    try {
      await adminFetch(path, { json });
      showToast({ tone: "success", message: ok });
      onChange();
      return true;
    } catch (err) {
      showToast({ tone: "danger", message: err instanceof Error ? err.message : "Bajarib bo'lmadi" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function grant() {
    // Bitta bosish — bitta requestId (javob kelguncha qayta bosilsa ham shu ID ketadi).
    const requestId = grantRequest ?? newRequestId();
    setGrantRequest(requestId);
    const done = await run(`final-exam/users/${userId}/access`, { duration, ignoreCourse: access.course.blocked ? ignoreCourse : false, requestId }, "Imtihon ochildi");
    if (done) setGrantRequest(null);
  }

  const toggleType = (t: FinalExamType) => setRefreshTypes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  const activeTypes = access.types.filter((t) => refreshTypes.includes(t.type) && t.hasActive);

  return (
    <div className="flex flex-col gap-4" data-testid="exam-access">
      <div className="rounded-2xl border border-border p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-foreground">Imtihonga kirish</span>
          {!access.window.enforced ? (
            <Badge tone="muted">Jadval o&apos;chiq — imtihon ochiq</Badge>
          ) : access.window.open ? (
            <Badge tone="success">Jadval bo&apos;yicha ochiq</Badge>
          ) : (
            <Badge tone="muted">Jadval bo&apos;yicha yopiq</Badge>
          )}
          {access.grant ? (
            <Badge tone="warning" data-testid="exam-access-granted">
              Shaxsan ochilgan
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground">shaxsan ochilmagan</span>
          )}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {access.window.enforced && !access.window.open && access.window.opensAt ? `Hammaga ochilishi: ${formatDateTime(access.window.opensAt)}. ` : ""}
          {access.window.enforced && access.window.open && access.window.closesAt ? `Hammaga yopilishi: ${formatDateTime(access.window.closesAt)}. ` : ""}
        </p>
        {access.grant && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning/10 px-3 py-2.5 text-sm" data-testid="exam-access-grant">
            <span className="text-foreground">
              {access.grant.expiresAt ? <>Ochiq: {formatDateTime(access.grant.expiresAt)} gacha</> : <>Ochiq: admin yopgunicha</>}
              <span className="text-muted-foreground">
                {" "}
                · {access.grant.grantedBy ?? "admin"}, {formatDateTime(access.grant.grantedAt)}
                {access.grant.ignoreCourse ? " · kurs shartisiz" : ""}
              </span>
            </span>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(`final-exam/users/${userId}/access/revoke`, {}, "Imtihon yopildi")} data-testid="exam-access-revoke">
              Yopish
            </Button>
          </div>
        )}

        {blocked ? (
          <div className="mt-3 rounded-xl border border-danger/30 bg-danger/5 px-3 py-2.5 text-sm" role="alert" data-testid="exam-access-blockers">
            <p className="flex items-center gap-2 font-semibold text-foreground">
              <ShieldAlertIcon className="size-4 text-danger" /> Imtihonni ochib bo&apos;lmaydi
            </p>
            <ul className="mt-1 list-disc pl-6 text-muted-foreground">
              {access.blockers.map((b) => (
                <li key={b}>{BLOCKER_LABEL[b] ?? b}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {access.course.blocked && (
              <label className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5 text-sm" data-testid="exam-access-course">
                <input type="checkbox" className="mt-0.5" checked={ignoreCourse} onChange={(e) => setIgnoreCourse(e.target.checked)} data-testid="exam-access-ignore-course" />
                <span>
                  <b className="text-foreground">Kurs tugatilmagan</b> ({access.course.remainingTopics} ta mavzu qolgan).{" "}
                  <span className="text-muted-foreground">Shu shartsiz ochish uchun belgilang.</span>
                </span>
              </label>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Select value={duration} onChange={(e) => setDuration(e.target.value as typeof duration)} aria-label="Muddat" data-testid="exam-access-duration">
                {DURATIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </Select>
              <Button size="sm" disabled={busy || courseBlocks} onClick={grant} data-testid="exam-access-grant-button">
                <LockOpenIcon className="size-4" />
                {access.grant ? "Muddatni almashtirish" : "Imtihonni ochish"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Faqat haftalik jadvalni chetlab o&apos;tadi. Muddat tugasa yoki yopilsa, yangi urinish boshlanmaydi, boshlangani oxirigacha davom etadi.
            </p>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border p-4" data-testid="exam-refresh">
        <p className="font-semibold text-foreground">Urinishlarni yangilash</p>
        <div className="mt-2 flex flex-wrap gap-3">
          {access.types.map((t) => (
            <label key={t.type} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm">
              <input type="checkbox" checked={refreshTypes.includes(t.type)} onChange={() => toggleType(t.type)} data-testid={`exam-refresh-${t.type}`} />
              <span className="text-foreground">{EXAM_TYPE_LABEL[t.type]}</span>
              <Badge tone={t.used >= t.max ? "warning" : "muted"} data-testid={`exam-used-${t.type}`}>
                {t.used} / {t.max}
              </Badge>
              {t.hasActive && <span className="text-xs text-warning">tugallanmagan bor</span>}
            </label>
          ))}
          <Button variant="secondary" size="sm" disabled={busy || refreshTypes.length === 0} onClick={() => setConfirm({ requestId: newRequestId() })} data-testid="exam-refresh-open">
            <RefreshCwIcon className="size-4" /> Urinishlarni yangilash
          </Button>
        </div>
        {confirm && (
          <div className="mt-3 rounded-xl border border-brand/40 bg-brand/5 p-3 text-sm" role="dialog" aria-label="Tasdiqlash" data-testid="exam-refresh-confirm">
            <p className="text-foreground">
              <b>{userName}</b>: {refreshTypes.map((t) => EXAM_TYPE_LABEL[t]).join(" va ")} urinishlari yangilanadi.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Eski urinishlar o&apos;chirilmaydi: tarixda va bu yerda ko&apos;rinadi, faqat yangi hisobga kirmaydi. Berilgan sertifikat saqlanadi. Yangi o&apos;rtacha faqat yangi urinishlardan.
            </p>
            {activeTypes.length > 0 && (
              <p className="mt-2 rounded-lg bg-warning/10 px-2 py-1.5 text-xs text-foreground" data-testid="exam-refresh-active-warning">
                Diqqat: {activeTypes.map((t) => EXAM_TYPE_LABEL[t.type]).join(", ")} bo&apos;yicha tugallanmagan urinish bor. U buzilmaydi — o&apos;quvchi uni oxirigacha yechadi, lekin u
                yangi hisobga kirmaydi.
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                disabled={busy}
                onClick={async () => {
                  if (await run(`final-exam/users/${userId}/refresh`, { types: refreshTypes, requestId: confirm.requestId }, "Urinishlar yangilandi")) {
                    setConfirm(null);
                    setRefreshTypes([]);
                  }
                }}
                data-testid="exam-refresh-confirm-button"
              >
                Ha, yangilash
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setConfirm(null)}>
                Bekor
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

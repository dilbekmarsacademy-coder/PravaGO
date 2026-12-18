"use client";

import { useEffect, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { adminFetch } from "@/lib/admin/api";
import { formatDateTime } from "@/lib/admin/format";
import { Badge } from "@/components/shared/Badge";
import { Button } from "@/components/shared/Button";
import { Modal } from "@/components/shared/Modal";
import { showToast } from "@/components/shared/Toast";
import { Panel, TextInput } from "@/components/admin/ui";

// Yangi haftalik jadval (WEEKLY_SCHEDULE_START): shanba 01:00 "exam" va dushanba 22:00 "daily".
// Holat, dryRun (faqat sanaydi) va qo'lda bajarish (faqat OWNER — server tekshiradi).

export type ScheduledKind = "exam" | "daily";

interface LastReset {
  weekKey: string;
  status: "running" | "done" | "failed" | "covered";
  triggeredBy: string;
  startedAt: string;
  finishedAt: string | null;
  affectedUsers: number;
  error: string | null;
}

export interface ScheduleState {
  serverNow: string;
  configured: boolean;
  start: string | null;
  active: boolean;
  legacyDisabled: boolean;
  window: { enforced: boolean; open: boolean; opensAt: string | null; closesAt: string | null };
  next: { exam: string; daily: string } | null;
  last: { exam: LastReset | null; daily: LastReset | null };
}

interface Counts {
  topicTests: number;
  randomTests: number;
  answers: number;
  aiInsights: number;
  videoProgress: number;
  keywordReviews: number;
  keywordViews: number;
  flowEnabled: number;
  finalExams: number;
}

interface RunResult {
  weekKey: string;
  skipped: boolean;
  dryRun: boolean;
  affectedUsers: number;
  counts: Counts;
}

const KIND: Record<ScheduledKind, { title: string; when: string; confirm: string }> = {
  exam: { title: "Imtihon reset", when: "Shanba 01:00", confirm: "IMTIHONNI NOLLASH" },
  daily: { title: "Kunlik reset", when: "Dushanba 22:00", confirm: "KUNLIKNI NOLLASH" },
};

const STATUS_LABEL: Record<LastReset["status"], { label: string; tone: "success" | "danger" | "warning" | "muted" }> = {
  done: { label: "Bajarildi", tone: "success" },
  covered: { label: "Qoplangan", tone: "muted" },
  running: { label: "Bajarilmoqda", tone: "warning" },
  failed: { label: "Xato", tone: "danger" },
};

function describe(kind: ScheduledKind, r: RunResult): string {
  const c = r.counts;
  return kind === "exam"
    ? `${r.affectedUsers} ta foydalanuvchi — random testlar ${c.randomTests}, yakuniy imtihon urinishlari ${c.finalExams}.`
    : `${r.affectedUsers} ta foydalanuvchi — mavzu testlari ${c.topicTests}, javoblar ${c.answers}, video progressi ${c.videoProgress}, kalit so'zlar belgilari ${c.keywordReviews + c.keywordViews}; mavzular qulfi qayta yopiladi.`;
}

export function WeeklySchedulePanel({ state, onChanged }: { state: ScheduleState | null; onChanged: () => void }) {
  const [dry, setDry] = useState<Partial<Record<ScheduledKind, RunResult>>>({});
  const [runKind, setRunKind] = useState<ScheduledKind | null>(null);

  async function dryRun(kind: ScheduledKind) {
    try {
      const res = await adminFetch<RunResult>("weekly-resets/scheduled", { json: { kind, confirm: KIND[kind].confirm, dryRun: true } });
      setDry((d) => ({ ...d, [kind]: res }));
    } catch (err) {
      showToast({ tone: "danger", message: err instanceof Error ? err.message : "Hisoblab bo'lmadi" });
    }
  }

  if (!state) return null;
  return (
    <Panel title="Yangi jadval: shanba 01:00 va dushanba 22:00" className="mb-6">
      <div className="flex flex-col gap-4" data-testid="weekly-schedule-panel">
        <p className="text-sm text-muted-foreground">
          {!state.configured
            ? "O'chiq: WEEKLY_SCHEDULE_START o'rnatilmagan. Eski shanba 22:00 yangilanishi ishlayapti."
            : state.active
              ? `Faol (${formatDateTime(state.start!)} dan). Eski shanba 22:00 yangilanishi o'chirilgan.`
              : `Kuchga kiradi: ${formatDateTime(state.start!)}. Ungacha eski shanba 22:00 yangilanishi ishlaydi.`}
        </p>
        {state.active && (
          <p className="text-sm text-foreground">
            Yakuniy imtihon:{" "}
            {state.window.open ? (
              <Badge tone="success">ochiq — {state.window.closesAt ? formatDateTime(state.window.closesAt) : ""} gacha</Badge>
            ) : (
              <Badge tone="muted">yopiq — {state.window.opensAt ? formatDateTime(state.window.opensAt) : ""} da ochiladi</Badge>
            )}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {(["exam", "daily"] as const).map((kind) => {
            const last = state.last[kind];
            return (
              <div key={kind} className="rounded-xl border border-border p-4" data-testid={`schedule-${kind}`}>
                <p className="font-semibold text-foreground">
                  {KIND[kind].title} <span className="text-xs font-normal text-muted-foreground">· {KIND[kind].when}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Keyingisi: {state.next ? formatDateTime(state.next[kind]) : "—"}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Oxirgisi:{" "}
                  {last ? (
                    <>
                      {formatDateTime(last.startedAt)} <Badge tone={STATUS_LABEL[last.status].tone}>{STATUS_LABEL[last.status].label}</Badge>{" "}
                      {last.status === "done" && `${last.affectedUsers} ta foydalanuvchi`}
                      {last.error && <span className="block text-danger">{last.error}</span>}
                    </>
                  ) : (
                    "—"
                  )}
                </p>
                {dry[kind] && <p className="mt-2 text-xs text-foreground">Sinov (dryRun): {describe(kind, dry[kind]!)}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => dryRun(kind)} data-testid={`schedule-${kind}-dry`}>
                    Hisoblash (dryRun)
                  </Button>
                  {state.active && (
                    <Button variant="danger" size="sm" onClick={() => setRunKind(kind)} data-testid={`schedule-${kind}-run`}>
                      Hozir bajarish
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <ScheduledRunDialog kind={runKind} onClose={() => setRunKind(null)} onDone={onChanged} />
    </Panel>
  );
}

/** Qo'lda bajarish: avval dryRun sonlari, keyin tasdiq iborasi. Faqat OWNER (server 403 qaytaradi). */
function ScheduledRunDialog({ kind, onClose, onDone }: { kind: ScheduledKind | null; onClose: () => void; onDone: () => void }) {
  const [word, setWord] = useState("");
  const [preview, setPreview] = useState<RunResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!kind) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWord("");
    setPreview(null);
    adminFetch<RunResult>("weekly-resets/scheduled", { json: { kind, confirm: KIND[kind].confirm, dryRun: true } })
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [kind]);

  if (!kind) return null;
  const confirm = KIND[kind].confirm;

  async function run() {
    setBusy(true);
    try {
      const res = await adminFetch<RunResult>("weekly-resets/scheduled", { json: { kind, confirm: word.trim() } });
      showToast({ tone: "success", message: res.skipped ? "Allaqachon bajarilgan" : `Bajarildi: ${res.affectedUsers} ta foydalanuvchi` });
      onClose();
      onDone();
    } catch (err) {
      showToast({ tone: "danger", message: err instanceof Error ? err.message : "Bajarib bo'lmadi" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      icon={<TriangleAlertIcon className="size-5 text-danger" />}
      title={`${KIND[kind].title} — hozir bajarish`}
      description="Ozod qilinmagan barcha o'quvchilarning natijalari arxivlanib, hozirning o'zida nolga tushadi. Faqat sayt egasi (OWNER) bajara oladi."
    >
      <div className="flex flex-col gap-3" data-testid="schedule-run-dialog">
        <p className="text-sm text-muted-foreground">{preview ? `Ta'sirlanadi: ${describe(kind, preview)}` : "Hisoblanmoqda…"}</p>
        <label className="text-sm text-foreground">
          Tasdiqlash uchun <b className="font-mono">{confirm}</b> deb yozing:
          <TextInput value={word} onChange={(e) => setWord(e.target.value)} className="mt-1.5" autoComplete="off" name="schedule-confirm" data-testid="schedule-confirm-input" />
        </label>
        <div className="flex gap-2">
          <Button variant="danger" size="sm" disabled={busy || word.trim() !== confirm} onClick={run} data-testid="schedule-confirm-run">
            Bajarish
          </Button>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Bekor qilish
          </Button>
        </div>
      </div>
    </Modal>
  );
}

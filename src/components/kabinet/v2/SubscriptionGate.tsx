"use client";

// Global "obuna kerak" / "Premium tarifida" oynasi. Hodisa: backend 403
// (PAYMENT_REQUIRED / VIDEO_NOT_INCLUDED, qarang: authFetch) yoki qulflangan
// bo'lim bosilganda `requestSubscriptionGate()`. Kabinetga `?obuna=1` bilan
// qaytilganda ham ochiladi.

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CrownIcon, LockKeyholeIcon } from "lucide-react";
import { Modal } from "@/components/shared/Modal";
import { buttonClasses } from "@/components/shared/Button";
import { useLocale } from "@/lib/i18n/useLocale";
import { gateFromQuery, onSubscriptionGate, type GateKind } from "@/lib/subscription-gate";

export const TARIFFS_HREF = "/kabinet/obuna#tariflar";

export default function SubscriptionGateHost() {
  const { t } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [kind, setKind] = useState<GateKind | null>(null);

  useEffect(() => onSubscriptionGate(setKind), []);

  // `/kabinet?obuna=1` — boshqa sahifadan qaytilgan; parametr URL'dan olib tashlanadi.
  useEffect(() => {
    if (!pathname.startsWith("/kabinet")) return;
    const params = new URLSearchParams(window.location.search);
    const fromQuery = gateFromQuery(params.get("obuna"));
    if (!fromQuery) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKind(fromQuery);
    params.delete("obuna");
    const rest = params.toString();
    router.replace(`${pathname}${rest ? `?${rest}` : ""}`, { scroll: false });
  }, [pathname, router]);

  const premium = kind === "premium";
  const exam = kind === "exam";
  return (
    <Modal
      open={kind !== null}
      onOpenChange={(open) => !open && setKind(null)}
      title={premium ? t.kv2.gate.premiumTitle : exam ? t.kv2.gate.examTitle : t.kv2.gate.title}
      description={premium ? t.kv2.gate.premiumDesc : exam ? t.kv2.gate.examDesc : t.kv2.gate.desc}
      icon={
        <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-neon-orange/20 to-gold/20 text-gold ring-1 ring-gold/30">
          {premium ? <CrownIcon className="size-6" aria-hidden /> : <LockKeyholeIcon className="size-6" aria-hidden />}
        </span>
      }
    >
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end" data-testid="subscription-gate" data-kind={kind ?? ""}>
        <button type="button" onClick={() => setKind(null)} className={buttonClasses({ variant: "secondary", size: "md" })}>
          {t.kv2.gate.close}
        </button>
        <Link href={TARIFFS_HREF} onClick={() => setKind(null)} className={buttonClasses({ size: "md" })} data-testid="subscription-gate-tariffs">
          {t.kv2.gate.toTariffs}
        </Link>
      </div>
    </Modal>
  );
}

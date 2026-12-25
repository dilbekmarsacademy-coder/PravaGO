"use client";

// Oyna darvozasi: faqat kabinet bosh sahifasida (/kabinet) ulanadi, shu sabab test,
// imtihon, video va to'lov sahifalarida umuman yo'q. Oyna kodi kerak bo'lgandagina yuklanadi.

import { useEffect, useRef, useState, type ComponentType } from "react";
import type { Me } from "@/lib/api/account";
import { STAGING, WHATS_NEW_ENABLED } from "@/config/features";
import { hasSeenWhatsNew, isWhatsNewReplay, markWhatsNewSeen, shouldShowWhatsNew } from "@/lib/whats-new";
import type { WhatsNewDialogProps } from "./WhatsNewDialog";

interface Props {
  me: Me | null;
  onReveal: () => void;
  focusTarget: () => HTMLElement | null;
}

export default function WhatsNew({ me, onReveal, focusTarget }: Props) {
  const [Dialog, setDialog] = useState<ComponentType<WhatsNewDialogProps> | null>(null);
  const decided = useRef(false);

  useEffect(() => {
    if (!me || !WHATS_NEW_ENABLED || decided.current) return;
    decided.current = true;
    const replay = isWhatsNewReplay(STAGING, window.location.search);
    if (!replay && !shouldShowWhatsNew({ enabled: WHATS_NEW_ENABLED, registeredAt: me.registeredAt, now: Date.now(), seen: hasSeenWhatsNew() })) return;
    import("./WhatsNewDialog")
      .then((mod) => {
        // Yuklanguncha foydalanuvchi boshqa sahifaga o'tgan bo'lsa — keyingi safar chiqadi.
        if (window.location.pathname !== "/kabinet") return;
        if (!markWhatsNewSeen() && !replay) return;
        setDialog(() => mod.default);
      })
      .catch(() => undefined);
  }, [me]);

  return Dialog ? <Dialog onClosed={() => setDialog(null)} onReveal={onReveal} focusTarget={focusTarget} /> : null;
}

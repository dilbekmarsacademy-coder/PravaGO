"use client";

// "PravaIshonch yangilandi!" oynasi. Fokus qamrovi va Esc — base-ui Dialog'dan.

import { useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { BookOpenCheckIcon, ScrollTextIcon, SwordsIcon, TrophyIcon, XIcon } from "lucide-react";
import { Logo } from "@/components/shared/Logo";
import { useLocale } from "@/lib/i18n/useLocale";
import { playReveal, prefersReducedMotion, supportsReveal } from "./reveal";
import { WHATS_NEW_TEXTS } from "./texts";

const ICONS = [BookOpenCheckIcon, TrophyIcon, ScrollTextIcon, SwordsIcon];

export interface WhatsNewDialogProps {
  /** Oyna butunlay yopildi. `focusTarget` ga fokus qaytadi. */
  onClosed: () => void;
  /** Tugma bosildi: kabinet kartalari ketma-ket suzib chiqadi. */
  onReveal: () => void;
  focusTarget: () => HTMLElement | null;
}

export default function WhatsNewDialog({ onClosed, onReveal, focusTarget }: WhatsNewDialogProps) {
  const { locale } = useLocale();
  const text = WHATS_NEW_TEXTS[locale];
  const [open, setOpen] = useState(true);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef(false);

  function handleOpenNew() {
    const button = buttonRef.current;
    if (doneRef.current || !button) return;
    doneRef.current = true;
    if (prefersReducedMotion()) return setOpen(false);
    if (!supportsReveal()) {
      // Eski brauzer: oyna silliq so'nadi, kartalar suzib chiqadi.
      onReveal();
      return setOpen(false);
    }
    playReveal(button.getBoundingClientRect(), () => {
      flushSync(() => {
        onReveal();
        onClosed();
      });
      focusTarget()?.focus({ preventScroll: true });
    });
  }

  // Tab oyna ichida aylanadi (oxirgi tugmadan keyin — birinchisi va aksincha).
  function keepFocusInside(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Tab") return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button");
    const edge = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];
    if (document.activeElement !== edge && event.currentTarget.contains(document.activeElement)) return;
    event.preventDefault();
    (event.shiftKey ? buttons[buttons.length - 1] : buttons[0]).focus();
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen} onOpenChangeComplete={(next) => !next && onClosed()} disablePointerDismissal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="wn-backdrop fixed inset-0 z-50 bg-black/70 backdrop-blur-[6px]" />
        <DialogPrimitive.Popup
          initialFocus={buttonRef}
          onKeyDown={keepFocusInside}
          finalFocus={() => focusTarget() ?? true}
          className="wn-popup fixed inset-0 z-50 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[min(26rem,calc(100vw-2rem))] outline-none"
          data-testid="whats-new"
        >
          <div className="wn-glow" aria-hidden />
          <div className="relative max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-3xl border border-gold/40 bg-popover p-5 shadow-2xl sm:p-7">
            <div className="pr-10">
              <Logo className="h-9 w-auto sm:h-10" />
            </div>
            <DialogPrimitive.Title className="mt-5 font-display text-2xl leading-tight font-bold text-balance text-foreground">{text.title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-2 text-sm text-pretty text-muted-foreground">{text.desc}</DialogPrimitive.Description>
            <ul className="mt-5 flex flex-col gap-2.5">
              {text.items.map((item, i) => {
                const Icon = ICONS[i];
                return (
                  <li key={item} className="flex items-center gap-3 text-sm font-medium text-foreground">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gradient-to-br from-neon-orange/20 to-gold/15 text-gold">
                      <Icon className="size-4.5" aria-hidden />
                    </span>
                    {item}
                  </li>
                );
              })}
            </ul>
            <button
              ref={buttonRef}
              type="button"
              onClick={handleOpenNew}
              className="mt-6 flex min-h-12 w-full items-center justify-center rounded-full bg-gradient-to-r from-brand to-brand-2 px-5 py-3 font-display font-bold text-brand-foreground transition-transform hover:scale-[1.01] focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-popover focus-visible:outline-none active:scale-[0.99] motion-reduce:transition-none motion-reduce:hover:scale-100"
              data-testid="whats-new-open"
            >
              {text.button}
            </button>
            <DialogPrimitive.Close
              className="absolute top-4 right-4 flex size-10 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              data-testid="whats-new-close"
            >
              <XIcon className="size-4.5" aria-hidden />
              <span className="sr-only">{text.close}</span>
            </DialogPrimitive.Close>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

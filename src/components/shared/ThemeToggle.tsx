"use client";

import { useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";

export type Theme = "light" | "dark";

const listeners = new Set<() => void>();

// Tugma har doim HAQIQIY rejimni ko'rsatadi: <html> klassi qayerdan o'zgarmasin
// (setTheme, <head> skripti, boshqa vkladka) — kuzatuvchi xabar beradi.
let observer: MutationObserver | null = null;

function notify() {
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key !== "theme") return;
  document.documentElement.classList.toggle("dark", event.newValue !== "light");
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!observer && typeof MutationObserver !== "undefined") {
    observer = new MutationObserver(notify);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && observer) {
      observer.disconnect();
      observer = null;
      window.removeEventListener("storage", onStorage);
    }
  };
}

function getSnapshot(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

// Bloklovchi <head> skripti ham "dark"ni sukut bo'yicha tanlaydi — mos keladi.
function getServerSnapshot(): Theme {
  return "dark";
}

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem("theme", theme);
  } catch {
    // localStorage mavjud bo'lmasa (masalan, shaxsiy oynada) e'tiborsiz qoldiramiz.
  }
  notify();
}

interface ThemeToggleProps {
  className?: string;
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export default function ThemeToggle({ className }: ThemeToggleProps) {
  const theme = useTheme();
  const { t } = useLocale();
  const label = theme === "dark" ? t.theme.toLight : t.theme.toDark;

  return (
    <button
      type="button"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-foreground transition-colors outline-none hover:border-info/50 hover:text-info focus-visible:ring-2 focus-visible:ring-brand",
        className,
      )}
    >
      {theme === "dark" ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
    </button>
  );
}

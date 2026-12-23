"use client";

import { useState } from "react";
import { MenuIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/useLocale";
import ThemeToggle from "@/components/shared/ThemeToggle";
import LanguageSwitcher from "./LanguageSwitcher";
import Link from "next/link";
import { Logo } from "@/components/shared/Logo";

interface HeaderProps {
  /** "Kirish" — kirish oynasi (kirgan foydalanuvchi — kabinet). */
  onLogin: () => void;
  /** "Boshlash" — ro'yxatdan o'tish oynasi (kirgan foydalanuvchi — kabinet). */
  onStart: () => void;
  /** Foydalanuvchi akkauntga kirgan — ikkala tugma o'rniga "Kabinetga o'tish". */
  signedIn: boolean;
}

const START_BUTTON =
  "glow-orange-hover h-auto shrink-0 rounded-full border-0 bg-gradient-to-r from-neon-orange to-neon-orange-2 px-5 py-2.5 text-sm font-bold whitespace-nowrap text-on-orange hover:from-neon-orange hover:to-neon-orange-2";
const LOGIN_BUTTON =
  "h-auto shrink-0 rounded-full border border-border bg-transparent px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-foreground hover:border-gold hover:bg-transparent hover:text-gold";

export default function Header({ onLogin, onStart, signedIn }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { t } = useLocale();

  const navLinks = [
    { href: "#bosh-sahifa", label: t.header.nav.boshSahifa },
    { href: "#dastur", label: t.header.nav.dastur },
    { href: "#qanday-ishlaydi", label: t.header.nav.qandayIshlaydi },
    { href: "#afzalliklar", label: t.header.nav.afzalliklar },
    { href: "/tariflar", label: t.footer.links.tariffs },
    { href: "#biz-haqimizda", label: t.header.nav.bizHaqimizda },
  ];

  return (
    <header className="fixed inset-x-0 top-[var(--reset-banner-h,0px)] z-40 border-b border-border bg-background/95 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-8">
        <Link href="/" aria-label={t.header.brand} className="flex shrink-0 items-center">
          <Logo priority className="h-8 sm:h-9 lg:h-11" />
        </Link>

        <nav className="hidden items-center gap-4 lg:flex xl:gap-5">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-gold"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex xl:gap-2.5">
          <LanguageSwitcher />
          <ThemeToggle />
          {signedIn ? (
            <Button onClick={onStart} className={START_BUTTON} data-testid="header-kabinet">
              {t.auth.toKabinet}
            </Button>
          ) : (
            <>
              <Button onClick={onLogin} className={LOGIN_BUTTON} data-testid="header-login">
                {t.auth.login}
              </Button>
              <Button onClick={onStart} className={START_BUTTON} data-testid="header-start">
                {t.auth.start}
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 lg:hidden">
          <LanguageSwitcher />
          {/* 360 px telefonda joy yetmaydi — mavzu tugmasi menyu ichida. */}
          <ThemeToggle className="hidden sm:flex" />
          {/* Telefonda ham "Kirish" doim ko'rinadi (menyu ochmasdan). */}
          {!signedIn && (
            <Button onClick={onLogin} className={cn(LOGIN_BUTTON, "px-3 py-2")} data-testid="header-login-mobile">
              {t.auth.login}
            </Button>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-foreground"
            aria-label={menuOpen ? t.header.menyuniYopish : t.header.menyuniOchish}
          >
            {menuOpen ? <XIcon className="size-4" /> : <MenuIcon className="size-4" />}
          </button>
        </div>
      </div>

      {/* Yopiq menyu joy egallamaydi: padding ichki o'ramda, 0fr qator uni to'liq yashiradi. */}
      <div
        inert={!menuOpen}
        className={cn(
          "grid overflow-hidden bg-background/95 backdrop-blur-xl transition-all duration-300 lg:hidden",
          menuOpen ? "grid-rows-[1fr] border-b border-border opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-1 px-5 py-4">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-gold"
              >
                {link.label}
              </a>
            ))}
            <div className="flex items-center justify-between rounded-lg px-3 py-1.5 sm:hidden">
              <span className="text-sm text-muted-foreground">{t.header.theme}</span>
              <ThemeToggle />
            </div>
            <div className="mt-2 flex flex-col gap-2 border-t border-border pt-3">
              <Button
                onClick={() => {
                  setMenuOpen(false);
                  onStart();
                }}
                className={cn(START_BUTTON, "w-full")}
              >
                {signedIn ? t.auth.toKabinet : t.auth.start}
              </Button>
              {!signedIn && (
                <Button
                  onClick={() => {
                    setMenuOpen(false);
                    onLogin();
                  }}
                  className={cn(LOGIN_BUTTON, "w-full")}
                >
                  {t.auth.login}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

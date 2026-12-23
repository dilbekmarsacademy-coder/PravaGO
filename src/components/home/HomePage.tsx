"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Header from "@/components/home/Header";
import Hero from "@/components/home/Hero";
import TrustStats from "@/components/home/TrustStats";
import CategorySection from "@/components/home/CategorySection";
import HowItWorks from "@/components/home/HowItWorks";
import ProductPreview from "@/components/home/ProductPreview";
import Pricing from "@/components/home/Pricing";
import Testimonials from "@/components/home/Testimonials";
import FinalCta from "@/components/home/FinalCta";
import AuthModal, { type AuthMode } from "@/components/auth/AuthModal";
import { hasSessionToken, takeKickReason, type KickReason } from "@/lib/api/session";
import { isSignedIn } from "@/lib/api/auth";
import { showToast } from "@/components/shared/Toast";
import { TRANSFER_FAILED_KEY } from "@/components/transfer/TransferView";
import { useLocale } from "@/lib/i18n/useLocale";
import type { ExamStatus } from "@/components/home/types";
import { SHOW_TESTIMONIALS } from "@/config/features";

/** `footer` — server komponent (SiteFooter: rekvizitlar serverda tekshiriladi). */
export default function HomePage({ footer }: { footer: ReactNode }) {
  const router = useRouter();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("register");
  const [examStatus, setExamStatus] = useState<ExamStatus | null>(null);
  const [kickReason, setKickReason] = useState<KickReason | null>(null);
  // null — hali tekshirilmoqda (token bor bo'lsa /me), true — akkauntga kirgan.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const signedInCheck = useRef<Promise<boolean> | null>(null);
  const { t } = useLocale();

  // Kirgan foydalanuvchi chiqarilmaydi: mavjud token bilan /me tekshiriladi (yangi sessiya ochilmaydi).
  useEffect(() => {
    const check = isSignedIn();
    signedInCheck.current = check;
    let cancelled = false;
    check.then((value) => {
      if (!cancelled) setSignedIn(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Eski domendan avtomatik kirish amalga oshmadi — "Qaytadan kiring".
  useEffect(() => {
    let failed = false;
    try {
      failed = sessionStorage.getItem(TRANSFER_FAILED_KEY) === "1";
      sessionStorage.removeItem(TRANSFER_FAILED_KEY);
    } catch {
      // ignore
    }
    if (failed) showToast({ tone: "danger", message: t.transfer.failed });
  }, [t]);

  // Sessiyasi bekor qilingan (boshqa qurilmadan kirilgan, admin chiqargan) — sabab
  // bilan darhol kirish oynasi. Eski havolalar ham shu oynani ochadi:
  // "/?kirish", "/#kirish" (kirish) va "/?royxat" (ro'yxatdan o'tish).
  useEffect(() => {
    const reason = takeKickReason();
    const params = new URLSearchParams(window.location.search);
    const wantsLogin = Boolean(reason) || params.has("kirish") || params.has("login") || window.location.hash === "#kirish";
    const wantsRegister = params.has("royxat");
    if (!wantsLogin && !wantsRegister) return;
    if (params.has("kirish") || params.has("login") || params.has("royxat") || window.location.hash === "#kirish") {
      window.history.replaceState(null, "", window.location.pathname);
    }
    /* eslint-disable react-hooks/set-state-in-effect */
    setKickReason(reason);
    setAuthMode(wantsLogin ? "login" : "register");
    setAuthOpen(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  /** Har bir harakat tugmasi: kirgan foydalanuvchi — kabinet, aks holda kirish oynasi. */
  const requireAuth = useCallback(
    async (mode: AuthMode, status?: ExamStatus) => {
      let known = signedIn;
      if (known === null && hasSessionToken()) known = await (signedInCheck.current ?? isSignedIn());
      if (known) {
        router.push("/kabinet");
        return;
      }
      if (status) setExamStatus(status);
      setKickReason(null);
      setAuthMode(mode);
      setAuthOpen(true);
    },
    [router, signedIn],
  );

  const start = () => void requireAuth("register");

  return (
    <>
      <Header onLogin={() => void requireAuth("login")} onStart={start} signedIn={signedIn === true} />
      <main className="relative z-10">
        <Hero onStart={start} />
        <TrustStats />
        <CategorySection onSelect={(status) => void requireAuth("register", status)} />
        <HowItWorks />
        <ProductPreview onStart={start} />
        <Pricing onStart={start} />
        {/* Namuna fikrlar yopiq — haqiqiy sharhlar kelganda NEXT_PUBLIC_SHOW_TESTIMONIALS=true. */}
        {SHOW_TESTIMONIALS && <Testimonials />}
        <FinalCta onStart={start} />
      </main>
      {footer}
      <AuthModal
        open={authOpen}
        onOpenChange={(open) => {
          setAuthOpen(open);
          if (!open) setKickReason(null);
        }}
        mode={authMode}
        onModeChange={setAuthMode}
        examStatus={examStatus}
        notice={kickReason}
      />
    </>
  );
}

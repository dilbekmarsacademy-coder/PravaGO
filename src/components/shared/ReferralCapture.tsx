"use client";

import { useEffect } from "react";
import { saveReferralCode } from "@/lib/referral";

/** ?ref=KOD ni eslab qoladi va manzildan olib tashlaydi (havola ulashilganda takrorlanmasin). */
export default function ReferralCapture() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const ref = url.searchParams.get("ref");
    if (!ref) return;
    saveReferralCode(ref);
    url.searchParams.delete("ref");
    window.history.replaceState(window.history.state, "", url.pathname + (url.search ? url.search : "") + url.hash);
  }, []);
  return null;
}

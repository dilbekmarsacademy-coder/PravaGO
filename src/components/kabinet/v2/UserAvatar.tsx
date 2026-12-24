"use client";

import { useState } from "react";
import { resolveAssetUrl } from "@/lib/api/test";
import { cn } from "@/lib/utils";

/** Avatar rasmi; yo'q yoki yuklanmasa — ism bosh harfi (olovrang-oltin doira). */
export default function UserAvatar({ name, url, className, testId }: { name: string; url: string | null | undefined; className?: string; testId?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const src = resolveAssetUrl(url);
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "?";
  const base = cn("flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold", className);
  if (src && failedUrl !== src) {
    // eslint-disable-next-line @next/next/no-img-element -- backend /media, o'lchami 256×256 — next/image optimizatsiyasi kerak emas
    return <img src={src} alt="" className={cn(base, "object-cover")} onError={() => setFailedUrl(src)} data-testid={testId} data-avatar="image" />;
  }
  return (
    <span className={cn(base, "bg-gradient-to-br from-neon-orange to-gold text-on-orange")} aria-hidden data-testid={testId} data-avatar="initials">
      {initials}
    </span>
  );
}

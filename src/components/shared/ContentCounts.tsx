"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ContentCounts } from "@/lib/content-stats";

// Server sahifasi olgan haqiqiy sonlar (biletlar, savollar) — bosh sahifa bo'limlariga.
const Ctx = createContext<ContentCounts | null>(null);

export function ContentCountsProvider({ value, children }: { value: ContentCounts | null; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useContentCounts(): ContentCounts | null {
  return useContext(Ctx);
}

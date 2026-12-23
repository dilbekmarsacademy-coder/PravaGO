"use client";

import { createContext, useContext } from "react";
import type { Me } from "@/lib/api/account";
import type { KabinetAccess } from "@/lib/progress/unlock";

export interface KabinetContextValue {
  /** null — hali yuklanmoqda yoki tarmoq xatosi (oxirgi ma'lum holat ishlatiladi). */
  me: Me | null;
  access: KabinetAccess;
  firstName: string;
  lastName: string;
  refresh: () => Promise<void>;
}

export const KabinetContext = createContext<KabinetContextValue | null>(null);

export function useKabinet(): KabinetContextValue {
  const value = useContext(KabinetContext);
  if (!value) throw new Error("useKabinet() KabinetShell ichida ishlatiladi");
  return value;
}

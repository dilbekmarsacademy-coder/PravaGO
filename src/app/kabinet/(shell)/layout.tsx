import type { ReactNode } from "react";
import KabinetShell from "@/components/kabinet/v2/KabinetShell";

// v2 kabinet qobig'i (yon menyu) — bosh ekran, kurs, biletlar, trenirovka, obuna, profil.
// Boshqa kabinet sahifalari (test, dars, imtihon) o'z sarlavhasi bilan, qobiqsiz.
export default function ShellLayout({ children }: { children: ReactNode }) {
  return <KabinetShell>{children}</KabinetShell>;
}

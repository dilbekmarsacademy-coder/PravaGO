import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MaintenanceView } from "@/components/shared/MaintenanceView";
import { siteMaintenance } from "@/lib/maintenance";

// Texnik tanaffus: proxy barcha sahifalarni (admin paneldan tashqari) shu yerga
// rewrite qiladi — brauzerdagi URL o'zgarmaydi. Tanaffus o'chiq bo'lsa — bosh sahifa.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Sayt hozircha ish faoliyatida emas — PravaIshonch" },
  robots: { index: false, follow: false },
};

export default function MaintenancePage() {
  if (!siteMaintenance()) redirect("/");
  return <MaintenanceView />;
}

import type { Metadata } from "next";
import TelegramPasswordView from "@/components/auth/TelegramPasswordView";

// Telegram botdan kelgan bir martalik havola: /parol-ornatish#t=<token>.
// Token URL fragmentida — serverga, loglarga va Referer'ga tushmaydi; sahifa qidiruvga yopiq.
export const metadata: Metadata = {
  title: { absolute: "Parol o'rnatish — PravaIshonch" },
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

export default function TelegramPasswordPage() {
  return <TelegramPasswordView />;
}

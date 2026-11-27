// Onlayn to'lov (Payme, Click): narxlar, buyurtma yaratish va holati. Narx faqat
// serverdan keladi; to'lov natijasi faqat buyurtma holatidan o'qiladi.

import type { OnlineTariffId } from "@/config/tariffs";
import { authFetch, currentSessionToken } from "./session";

export type { OnlineTariffId };
export type OrderStatus = "PENDING" | "PAID" | "CANCELLED";

export type PayProvider = "payme" | "click";

export interface OnlineTariffs {
  /** Kamida bitta provayder yoqilgan. */
  enabled: boolean;
  /** Eski backend'da yo'q — unda faqat Payme (enabled). */
  providers?: Record<PayProvider, boolean>;
  /** price — so'm; durationDays null — muddatsiz */
  tariffs: { id: OnlineTariffId; price: number; durationDays: number | null }[];
}

export interface Order {
  id: string;
  tariff: OnlineTariffId;
  /** tiyin */
  amount: number;
  status: OrderStatus;
}

/** Ommaviy: sessiya yo'q bo'lsa yangisi yaratilmaydi. */
export async function getOnlineTariffs(): Promise<OnlineTariffs> {
  const token = currentSessionToken();
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/payments/tariffs`, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  if (!res.ok) throw new Error(`tariffs: ${res.status}`);
  return (await res.json()) as OnlineTariffs;
}

export function createOrder(tariff: OnlineTariffId, provider: PayProvider = "payme"): Promise<Order & { checkoutUrl: string }> {
  return authFetch("/payments/create-order", { method: "POST", body: JSON.stringify({ tariff, provider }) });
}

export function getOrder(id: string): Promise<Order> {
  return authFetch(`/payments/order/${encodeURIComponent(id)}`);
}

// To'lov formalari uchun turlar. Haqiqiy to'lov oqimi — Payme/Click (backend orqali),
// bu yerda tarmoq chaqiruvi yo'q.

export type HostedPaymentMethod = "click" | "payme" | "uzum";
export type PaymentMethod = HostedPaymentMethod | "card";

export interface CardDetails {
  numberDigits: string;
  expiry: string;
  holderName?: string;
}

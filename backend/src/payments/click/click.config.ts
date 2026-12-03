import { paymentsEnabled } from "../payme/payme.config";

// Click sozlamalari — env so'rov vaqtida o'qiladi. Kalit logga va javobga chiqmaydi.

export interface ClickConfig {
  serviceId: string;
  merchantId: string;
  merchantUserId: string;
  secretKey: string;
}

const NAMES = ["CLICK_SERVICE_ID", "CLICK_MERCHANT_ID", "CLICK_MERCHANT_USER_ID", "CLICK_SECRET_KEY"] as const;

/** O'rnatilmagan env nomlari (qiymatlari emas). */
export function missingClickEnv(): string[] {
  return NAMES.filter((n) => !process.env[n]?.trim());
}

/**
 * Qat'iy: to'rttalasi ham bo'lishi, ID'lar faqat raqam bo'lishi shart. Aks holda
 * null — Click endpointlari -8 qaytaradi, create-order'da Click varianti o'chiq.
 */
export function clickConfig(): ClickConfig | null {
  if (missingClickEnv().length) return null;
  const [serviceId, merchantId, merchantUserId, secretKey] = NAMES.map((n) => process.env[n]!.trim());
  if (![serviceId, merchantId, merchantUserId].every((v) => /^\d{1,20}$/.test(v))) return null;
  return { serviceId, merchantId, merchantUserId, secretKey };
}

/** Click orqali to'lov boshlash mumkinmi (Payme kabi PAYMENTS_ENABLED ga bo'ysunadi). */
export function clickAvailable(): boolean {
  return paymentsEnabled() && clickConfig() !== null;
}

const RETURN_URL = "https://www.pravaishonch.uz/kabinet/tolov-natija";

/** tiyin → Click summasi, doim ikki kasr bilan: 4800000 → "48000.00", 4800050 → "48000.50" (butun sonlarda, float'siz). */
export function tiyinToSom(tiyin: number): string {
  if (!Number.isSafeInteger(tiyin) || tiyin < 0) throw new Error("tiyinToSom: summa manfiy bo'lmagan butun son bo'lishi kerak");
  const som = Math.trunc(tiyin / 100);
  const rest = tiyin - som * 100;
  return `${som}.${String(rest).padStart(2, "0")}`;
}

/** Click to'lov sahifasi ("Кнопка оплаты — С переходом"): https://my.click.uz/services/pay/?... */
export function clickCheckoutUrl(order: { id: string; amount: number }): string {
  const cfg = clickConfig()!;
  const params = new URLSearchParams({
    service_id: cfg.serviceId,
    merchant_id: cfg.merchantId,
    merchant_user_id: cfg.merchantUserId,
    transaction_param: order.id,
    amount: tiyinToSom(order.amount),
    return_url: `${RETURN_URL}?order=${order.id}`,
  });
  return `https://my.click.uz/services/pay/?${params.toString()}`;
}

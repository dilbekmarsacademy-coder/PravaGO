import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { Order, OrderStatus, Prisma, Tariff } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { clickAvailable, clickCheckoutUrl } from "./click/click.config";
import { paymeCheckoutUrl, paymentsAvailableFor } from "./payme/payme.config";
import { PaymeService } from "./payme/payme.service";
import { ONLINE_TARIFFS, TARIFF_IDS, addsAccess, tariffRank, toTiyin } from "./tariffs";

type Tx = Prisma.TransactionClient;
const DAY_MS = 86_400_000;
/** To'lovi boshlanmagan shu tarifdagi yangi buyurtma qayta ishlatiladi. */
const REUSE_MS = 3600_000;

// Provayderdan mustaqil: Payme, Click (keyin Uzum) ham shu funksiyalarni o'z DB tranzaksiyasi ichida chaqiradi.

/** Buyurtma qatorini qulflab o'qiydi (parallel so'rovlar navbatga turadi). */
export async function lockOrder(tx: Tx, id: string): Promise<Order | null> {
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${id} FOR UPDATE`;
  return tx.order.findUnique({ where: { id } });
}

/** Buyurtma qulflangan va PENDING bo'lishi shart. */
export async function markOrderPaid(tx: Tx, order: Order, now: Date): Promise<void> {
  // Foydalanuvchisi o'chirilgan buyurtma PENDING bo'lib qolmaydi (detachUserOrders) — bu himoya qatlami.
  if (!order.userId) throw new Error(`markOrderPaid: buyurtma ${order.id} foydalanuvchisiz`);
  const userId = order.userId;
  await tx.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: now } });
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  await tx.subscription.create({
    data: { userId, orderId: order.id, tariff: order.tariff, durationDays: order.durationDays, activatedAt: now, startsAt: now },
  });
  await replaySubscriptions(tx, userId);
}

/** Bekor qilish; to'langan bo'lsa obunasi olib tashlanadi. */
export async function cancelOrder(tx: Tx, order: Order, now: Date): Promise<void> {
  await tx.order.update({ where: { id: order.id }, data: { status: "CANCELLED", cancelledAt: now } });
  // Foydalanuvchi o'chirilgan bo'lsa obunasi ham yo'q — qayta hisoblanadigan kirish yo'q.
  if (order.status !== "PAID" || !order.userId) return;
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${order.userId} FOR UPDATE`;
  await tx.subscription.updateMany({ where: { orderId: order.id, revokedAt: null }, data: { revokedAt: now } });
  await replaySubscriptions(tx, order.userId);
}

/**
 * Foydalanuvchini o'chirishdan OLDIN (o'sha tranzaksiyada) chaqiriladi. Buyurtmalar va
 * Payme/Click tranzaksiyalari o'chmaydi (Order.userId → SET NULL): buyurtmaga ism, telefon
 * va eski ID nusxasi yoziladi; ochiq (PENDING) buyurtmalar bekor qilinadi — egasiz
 * buyurtma keyin to'lanib qolmasin (Payme/Click ularni "to'lab bo'lmaydi" deb rad etadi).
 */
export async function detachUserOrders(tx: Tx, user: { id: string; firstName: string | null; lastName: string | null; phone: string | null }, now: Date): Promise<void> {
  const name = [user.firstName, user.lastName].map((s) => s?.trim()).filter(Boolean).join(" ").slice(0, 200) || null;
  await tx.order.updateMany({ where: { userId: user.id }, data: { formerUserId: user.id, customerName: name, customerPhone: user.phone } });
  await tx.order.updateMany({ where: { userId: user.id, status: "PENDING" }, data: { status: "CANCELLED", cancelledAt: now } });
}

/**
 * Obunalardan kirishni qayta hisoblaydi. Standart muddatlari faollashgan tartibda
 * ketma-ket ulanadi (uzaytirish); Premium/Mentor muddatsiz va alohida — Standart
 * to'lovi yoki uning tugashi/bekor bo'lishi ularni pasaytirmaydi.
 */
async function replaySubscriptions(tx: Tx, userId: string): Promise<void> {
  const rows = await tx.subscription.findMany({ where: { userId, revokedAt: null }, orderBy: [{ activatedAt: "asc" }, { id: "asc" }] });
  let end = 0;
  let top: Tariff | null = null;
  for (const s of rows) {
    if (!top || tariffRank(s.tariff) >= tariffRank(top)) top = s.tariff;
    if (s.durationDays === null) {
      await tx.subscription.update({ where: { id: s.id }, data: { startsAt: s.activatedAt, expiresAt: null } });
      continue;
    }
    const start = Math.max(s.activatedAt.getTime(), end);
    end = start + s.durationDays * DAY_MS;
    await tx.subscription.update({ where: { id: s.id }, data: { startsAt: new Date(start), expiresAt: new Date(end) } });
  }
  await tx.user.update({
    where: { id: userId },
    data: { subscriptionUntil: end ? new Date(end) : null, subscriptionUnlimited: rows.some((s) => s.durationDays === null), subscriptionTariff: top },
  });
}

export const ORDER_PROVIDERS = ["payme", "click"] as const;
export type OrderProvider = (typeof ORDER_PROVIDERS)[number];

export interface OrderDto {
  id: string;
  tariff: Tariff;
  /** tiyin */
  amount: number;
  status: OrderStatus;
  createdAt: Date;
  paidAt: Date | null;
}

function toDto(o: Order): OrderDto {
  return { id: o.id, tariff: o.tariff, amount: o.amount, status: o.status, createdAt: o.createdAt, paidAt: o.paidAt };
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payme: PaymeService,
  ) {}

  tariffs(userId: string | undefined) {
    const providers = { payme: paymentsAvailableFor(userId), click: clickAvailable() };
    return { enabled: providers.payme || providers.click, providers, tariffs: TARIFF_IDS.map((id) => ({ id, ...ONLINE_TARIFFS[id] })) };
  }

  async create(userId: string, tariff: Tariff, provider: OrderProvider = "payme"): Promise<OrderDto & { checkoutUrl: string }> {
    if (provider === "payme" ? !paymentsAvailableFor(userId) : !clickAvailable()) {
      throw new ServiceUnavailableException({ statusCode: 503, code: "PAYMENTS_DISABLED", message: "Onlayn to'lov hozircha o'chiq" });
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.type === "CENTER") {
      throw new ConflictException({ statusCode: 409, code: "CENTER_ACCOUNT", message: "Markaz o'quvchisiga onlayn to'lov kerak emas" });
    }
    if (!user.registeredAt) throw new BadRequestException({ statusCode: 400, code: "NOT_REGISTERED", message: "Avval ro'yxatdan o'ting" });
    // Muddatsiz kirishi borga Standart yoki o'sha tarif sotilmaydi — ortiqcha pul olinmasin.
    if (!addsAccess(user, tariff)) throw new ConflictException({ statusCode: 409, code: "ALREADY_PAID", message: "Kurs allaqachon ochiq" });

    const { price, durationDays } = ONLINE_TARIFFS[tariff];
    const amount = toTiyin(price);
    const dbProvider = provider === "click" ? "CLICK" : "PAYME";
    const reusable = await this.prisma.order.findFirst({
      where: {
        userId,
        provider: dbProvider,
        tariff,
        amount,
        durationDays,
        status: "PENDING",
        createdAt: { gt: new Date(Date.now() - REUSE_MS) },
        paymeTransactions: { none: {} },
        clickTransactions: { none: {} },
      },
      orderBy: { createdAt: "desc" },
    });
    const order = reusable ?? (await this.prisma.order.create({ data: { userId, provider: dbProvider, tariff, amount, durationDays } }));
    return { ...toDto(order), checkoutUrl: provider === "click" ? clickCheckoutUrl(order) : paymeCheckoutUrl(order) };
  }

  /** Faqat egasiga; begona buyurtma ham 404. */
  async get(userId: string, id: string): Promise<OrderDto> {
    const find = () => this.prisma.order.findFirst({ where: { id, userId } });
    let order = await find();
    if (order?.status === "PENDING") {
      await this.payme.expireForOrder(id);
      order = await find();
    }
    if (!order) throw new NotFoundException("Buyurtma topilmadi");
    return toDto(order);
  }
}

import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { Prisma, type ClickTransaction, type Order } from "@prisma/client";
import { createHash, timingSafeEqual } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { lockOrder, markOrderPaid } from "../orders.service";
import { STATE as PAYME_STATE, redactForLog } from "../payme/payme.service";
import { addsAccess } from "../tariffs";
import { clickConfig, missingClickEnv, type ClickConfig } from "./click.config";

type Tx = Prisma.TransactionClient;
type Body = Record<string, unknown>;

export const CLICK_STATE = { PREPARED: 1, CONFIRMED: 2, CANCELLED: -1 } as const;
const ACTION = { PREPARE: 0, COMPLETE: 1 } as const;

/** Click Shop API xato kodlari. */
export const CLICK_ERROR = {
  SUCCESS: 0,
  SIGN_FAILED: -1,
  WRONG_AMOUNT: -2,
  ACTION_NOT_FOUND: -3,
  ALREADY_PAID: -4,
  ORDER_NOT_FOUND: -5,
  TRANSACTION_NOT_FOUND: -6,
  UPDATE_FAILED: -7,
  BAD_REQUEST: -8,
  CANCELLED: -9,
} as const;

const NOTE: Record<number, string> = {
  0: "Success",
  [-1]: "SIGN CHECK FAILED!",
  [-2]: "Incorrect parameter amount",
  [-3]: "Action not found",
  [-4]: "Already paid",
  [-5]: "Order does not exist",
  [-6]: "Transaction does not exist",
  [-7]: "Failed to update user",
  [-8]: "Error in request from click",
  [-9]: "Transaction cancelled",
};

class ClickFail {
  constructor(readonly error: number) {}
}

interface Fields {
  /** bigint — doim satr (JS Number aniqlikni yo'qotadi). */
  clickTransId: string;
  /** bigint — satr; Click yubormasa null. */
  clickPaydocId: string | null;
  serviceId: string;
  merchantTransId: string;
  merchantPrepareId: string | null;
  amount: string;
  action: string;
  signTime: string;
  signString: string;
  error: number;
}

export interface ClickReply {
  /** So'rovda kelgan matn aynan (bigint — Number'ga o'girilmaydi). */
  click_trans_id: string | null;
  merchant_trans_id: string | null;
  merchant_prepare_id?: number | null;
  merchant_confirm_id?: number | null;
  error: number;
  error_note: string;
}

/**
 * Forma (satr) yoki JSON (son) — satr ko'rinishida; boshqa tur yoki juda uzun — null.
 * JSON'dagi son faqat xavfsiz butun bo'lsa olinadi (summa — chekli son): katta bigint
 * JSON.parse'da aniqligini yo'qotgan bo'ladi, uni qabul qilib bo'lmaydi.
 */
function field(body: Body, key: string, max = 64): string | null {
  const v = body[key];
  const numOk = typeof v === "number" && (key === "amount" ? Number.isFinite(v) : Number.isSafeInteger(v));
  const s = typeof v === "string" ? v : numOk ? String(v) : null;
  if (s === null || !s || s.length > max || s.includes("\0")) return null;
  return s;
}

/** "48000", "48000.0", "48000.00" → tiyin (butun son, float'siz). Format noto'g'ri yoki tiyindan mayda qism — null. */
export function somToTiyin(amount: string): number | null {
  const m = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(amount);
  if (!m) return null;
  const frac = (m[2] ?? "").padEnd(2, "0");
  if (/[^0]/.test(frac.slice(2))) return null;
  return Number(m[1]) * 100 + Number(frac.slice(0, 2));
}

function md5(s: string): Buffer {
  return createHash("md5").update(s, "utf8").digest();
}

/** Click so'rovi logda: sign_string to'liq yozilmaydi. */
function forLog(body: Body | null): unknown {
  if (!body) return null;
  const copy: Body = { ...body };
  if (typeof copy.sign_string === "string") copy.sign_string = `${copy.sign_string.slice(0, 4)}…`;
  return redactForLog(copy);
}

@Injectable()
export class ClickService implements OnModuleInit {
  private readonly log = new Logger("Click");

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    // Faqat nomlar — qiymatlar yozilmaydi.
    const missing = missingClickEnv();
    if (missing.length) this.log.warn(`Click sozlanmagan (${missing.join(", ")} yo'q). Click to'lovlari o'chiq (prepare/complete -8, create-order 503).`);
    else if (!clickConfig()) this.log.warn("Click env noto'g'ri: CLICK_SERVICE_ID, CLICK_MERCHANT_ID, CLICK_MERCHANT_USER_ID faqat raqam bo'lishi kerak. Click to'lovlari o'chiq.");
  }

  prepare(body: unknown): Promise<ClickReply> {
    return this.handle(ACTION.PREPARE, body);
  }

  complete(body: unknown): Promise<ClickReply> {
    return this.handle(ACTION.COMPLETE, body);
  }

  private async handle(action: number, raw: unknown): Promise<ClickReply> {
    const body = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null) as Body | null;
    const base = {
      click_trans_id: body ? field(body, "click_trans_id", 20) : null,
      merchant_trans_id: body ? field(body, "merchant_trans_id") : null,
    };
    const idKey = action === ACTION.PREPARE ? "merchant_prepare_id" : "merchant_confirm_id";
    let reply: ClickReply;
    try {
      const cfg = clickConfig();
      if (!cfg || !body) throw new ClickFail(CLICK_ERROR.BAD_REQUEST);
      const f = this.parse(body, action);
      this.verifySign(cfg, f);
      if (f.serviceId !== cfg.serviceId) throw new ClickFail(CLICK_ERROR.BAD_REQUEST);
      const id = action === ACTION.PREPARE ? await this.doPrepare(f) : await this.doComplete(f);
      reply = { ...base, [idKey]: id, error: CLICK_ERROR.SUCCESS, error_note: NOTE[0] };
    } catch (err) {
      let code: number = CLICK_ERROR.BAD_REQUEST;
      if (err instanceof ClickFail) code = err.error;
      else if (action === ACTION.COMPLETE) {
        // Kutilmagan xato (masalan, obunani faollashtirishda): DB tranzaksiyasi to'liq
        // qaytarilgan, Click tranzaksiyasi PREPARED holatida qoladi — -7 bilan Click qayta
        // uradi va keyingi Complete obunani beradi. Logda sign va sirlar yo'q.
        code = CLICK_ERROR.UPDATE_FAILED;
        this.log.error(
          `complete failed (orderId=${base.merchant_trans_id ?? "-"}, click_trans_id=${base.click_trans_id ?? "-"}): ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
        );
      } else this.log.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
      reply = { ...base, [idKey]: null, error: code, error_note: NOTE[code] };
    }
    const name = action === ACTION.PREPARE ? "prepare" : "complete";
    this.log.log(`${name} ${JSON.stringify(forLog(body)).slice(0, 2000)} -> ${JSON.stringify(reply).slice(0, 1000)}`);
    return reply;
  }

  private parse(body: Body, action: number): Fields {
    const need = (key: string, re: RegExp, max = 64) => {
      const v = field(body, key, max);
      if (v === null || !re.test(v)) throw new ClickFail(CLICK_ERROR.BAD_REQUEST);
      return v;
    };
    const actionStr = need("action", /^-?\d{1,3}$/);
    // Prepare manziliga Complete (yoki aksincha) kelsa.
    if (Number(actionStr) !== action) throw new ClickFail(CLICK_ERROR.ACTION_NOT_FOUND);
    const errorStr = field(body, "error", 12) ?? "0";
    if (!/^-?\d{1,10}$/.test(errorStr)) throw new ClickFail(CLICK_ERROR.BAD_REQUEST);
    return {
      clickTransId: need("click_trans_id", /^\d{1,20}$/, 20),
      clickPaydocId: this.optional(body, "click_paydoc_id"),
      serviceId: need("service_id", /^\d{1,20}$/, 20),
      merchantTransId: need("merchant_trans_id", /^[^\s]{1,64}$/),
      merchantPrepareId: action === ACTION.COMPLETE ? need("merchant_prepare_id", /^\d{1,10}$/, 10) : null,
      amount: need("amount", /^\d{1,12}(\.\d{1,6})?$/, 20),
      action: actionStr,
      signTime: need("sign_time", /^[0-9: .\-T]{1,32}$/, 32),
      signString: need("sign_string", /^[0-9a-fA-F]{32}$/, 32),
      error: Number(errorStr),
    };
  }

  /** Ixtiyoriy bigint maydon: yo'q — null, bor bo'lsa faqat raqamlar (aks holda -8). */
  private optional(body: Body, key: string): string | null {
    if (body[key] === undefined || body[key] === "") return null;
    const v = field(body, key, 20);
    if (v === null || !/^\d{1,20}$/.test(v)) throw new ClickFail(CLICK_ERROR.BAD_REQUEST);
    return v;
  }

  /** md5(click_trans_id + service_id + SECRET_KEY + merchant_trans_id + [merchant_prepare_id] + amount + action + sign_time) — kelgan satrlar o'zgartirilmaydi. */
  private verifySign(cfg: ClickConfig, f: Fields): void {
    const expected = md5(f.clickTransId + f.serviceId + cfg.secretKey + f.merchantTransId + (f.merchantPrepareId ?? "") + f.amount + f.action + f.signTime);
    const got = Buffer.from(f.signString.toLowerCase(), "hex");
    if (got.length !== expected.length || !timingSafeEqual(got, expected)) throw new ClickFail(CLICK_ERROR.SIGN_FAILED);
  }

  private async doPrepare(f: Fields): Promise<number> {
    try {
      return await this.prepareLocked(f);
    } catch (err) {
      // Bir xil click_trans_id bir vaqtda ikki marta — ikkinchisi mavjud yozuvdan javob oladi.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return this.prepareLocked(f);
      throw err;
    }
  }

  private async prepareLocked(f: Fields): Promise<number> {
    const outcome = await this.prisma.$transaction(async (tx): Promise<number | ClickFail> => {
      const order = await lockOrder(tx, f.merchantTransId);
      const existing = await tx.clickTransaction.findUnique({ where: { clickTransId: f.clickTransId } });
      if (existing) {
        // Takroriy Prepare — o'sha javob.
        if (existing.orderId !== f.merchantTransId) return new ClickFail(CLICK_ERROR.BAD_REQUEST);
        if (existing.state === CLICK_STATE.CANCELLED) return new ClickFail(CLICK_ERROR.CANCELLED);
        return existing.prepareId;
      }
      const fail = await this.payableError(tx, order, f.amount);
      if (fail) return fail;
      const t = await tx.clickTransaction.create({ data: { clickTransId: f.clickTransId, clickPaydocId: f.clickPaydocId, orderId: order!.id, amount: order!.amount, state: CLICK_STATE.PREPARED } });
      return t.prepareId;
    });
    if (outcome instanceof ClickFail) throw outcome;
    return outcome;
  }

  /** Buyurtma Click orqali to'lanishi mumkinmi; mumkin bo'lmasa — xato kodi. */
  private async payableError(tx: Tx, order: Order | null, amount: string): Promise<ClickFail | null> {
    // Boshqa provayder buyurtmasi Click uchun "topilmadi" — Payme'da to'lanib ketmasin.
    if (!order || order.provider !== "CLICK") return new ClickFail(CLICK_ERROR.ORDER_NOT_FOUND);
    if (order.status === "PAID") return new ClickFail(CLICK_ERROR.ALREADY_PAID);
    if (order.status === "CANCELLED") return new ClickFail(CLICK_ERROR.CANCELLED);
    if (somToTiyin(amount) !== order.amount) return new ClickFail(CLICK_ERROR.WRONG_AMOUNT);
    // Foydalanuvchisi o'chirilgan buyurtma (odatda allaqachon CANCELLED — detachUserOrders).
    if (!order.userId) return new ClickFail(CLICK_ERROR.CANCELLED);
    // Payme'da jarayonda yoki to'langan (himoya qatlami: CLICK buyurtmasiga Payme tranzaksiyasi bo'lmasligi kerak).
    const payme = await tx.paymeTransaction.count({ where: { orderId: order.id, state: { in: [PAYME_STATE.CREATED, PAYME_STATE.PERFORMED] } } });
    if (payme) return new ClickFail(CLICK_ERROR.ALREADY_PAID);
    // Buyurtma ochiq turganda foydalanuvchi boshqa to'lov bilan shu (yoki yuqori) kirishni olgan bo'lsa.
    if (!addsAccess(await tx.user.findUniqueOrThrow({ where: { id: order.userId } }), order.tariff)) return new ClickFail(CLICK_ERROR.ALREADY_PAID);
    return null;
  }

  private async doComplete(f: Fields): Promise<number> {
    // Xato tranzaksiya ICHIDA otilmaydi: bekor qilish holati saqlanishi kerak.
    const outcome = await this.prisma.$transaction(async (tx): Promise<number | ClickFail> => {
      const found = await tx.clickTransaction.findUnique({ where: { clickTransId: f.clickTransId } });
      if (!found || found.orderId !== f.merchantTransId || String(found.prepareId) !== f.merchantPrepareId) return new ClickFail(CLICK_ERROR.TRANSACTION_NOT_FOUND);
      const order = (await lockOrder(tx, found.orderId))!;
      // Qulfdan keyin qayta o'qiladi — parallel Complete o'zgartirgan bo'lishi mumkin.
      const t = await tx.clickTransaction.findUniqueOrThrow({ where: { id: found.id } });
      if (t.state === CLICK_STATE.CONFIRMED) return t.confirmId!;
      if (t.state === CLICK_STATE.CANCELLED) return new ClickFail(CLICK_ERROR.CANCELLED);
      // Click tomonda to'lov o'tmadi (error < 0) — tranzaksiya bekor, buyurtma qayta to'lanishi mumkin.
      if (f.error < 0) return this.cancel(tx, t, CLICK_ERROR.CANCELLED);
      if (somToTiyin(f.amount) !== t.amount) return new ClickFail(CLICK_ERROR.WRONG_AMOUNT);
      if (order.status === "PAID") return this.cancel(tx, t, CLICK_ERROR.ALREADY_PAID);
      if (order.status !== "PENDING" || !order.userId) return this.cancel(tx, t, CLICK_ERROR.CANCELLED);
      if (!addsAccess(await tx.user.findUniqueOrThrow({ where: { id: order.userId } }), order.tariff)) return this.cancel(tx, t, CLICK_ERROR.ALREADY_PAID);
      await markOrderPaid(tx, order, new Date());
      const done = await tx.clickTransaction.update({ where: { id: t.id }, data: { state: CLICK_STATE.CONFIRMED, confirmId: t.prepareId, clickPaydocId: t.clickPaydocId ?? f.clickPaydocId } });
      return done.confirmId!;
    });
    if (outcome instanceof ClickFail) throw outcome;
    return outcome;
  }

  private async cancel(tx: Tx, t: ClickTransaction, error: number): Promise<ClickFail> {
    await tx.clickTransaction.update({ where: { id: t.id }, data: { state: CLICK_STATE.CANCELLED } });
    return new ClickFail(error);
  }
}

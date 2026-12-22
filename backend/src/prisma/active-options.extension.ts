// Arxivlangan (yumshoq o'chirilgan) variantlar uchun MARKAZIY filtr.
//
// Variantlar hech qachon qattiq o'chirilmaydi (id'lar eski urinishlarda — RandomTestAnswer.optionOrder,
// FinalExamAttempt.questions[].optionOrder, audit tarixida saqlanadi). Arxivlangani o'quvchiga ham,
// admin ro'yxatlariga ham chiqmasligi uchun filtr har bir so'rovga qo'lda emas, shu yerda — Prisma
// query extension orqali — avtomatik qo'shiladi:
//   • `option.findMany/findFirst/findUnique/count/aggregate/groupBy` → where.archivedAt = null;
//   • istalgan modelning include/select daraxtidagi `options` munosabati (va `_count.select.options`)
//     → where.archivedAt = null;
//   • where daraxtidagi `options: { some | none | every }` munosabat filtrlari faqat faol variantlarni ko'radi.
// Yozish amallarining `data` qismiga tegilmaydi (arxivlash/tiklash shu orqali ishlaydi).
//
// Arxivni ataylab ko'rish (admin "arxiv" ko'rinishi, eski javobni tekshirish, bekor qilish):
// where'da `archivedAt` kalitini aniq yozing (masalan `{ archivedAt: { not: null } }` yoki
// `{ archivedAt: ARCHIVED_ANY }`) — shunda filtr qo'shilmaydi.
//
// Eslatma: Question'dan boshqa modelda `options` nomli munosabat yo'q (schema.prisma). Yangi shunday
// munosabat qo'shilsa, OPTION_RELATION'ni yangilang.

import { Prisma } from "@prisma/client";

const OPTION_RELATION = "options";
/** Option modeli uchun filtr qo'shiladigan o'qish amallari. */
const OPTION_READS = new Set(["findMany", "findFirst", "findFirstOrThrow", "findUnique", "findUniqueOrThrow", "count", "aggregate", "groupBy"]);

/** `where.archivedAt` uchun "hammasi (arxiv ham)" qiymati: filtr qo'shilmaydi va hech narsani cheklamaydi. */
export const ARCHIVED_ANY = undefined;

type Obj = Record<string, unknown>;

function isPlainObject(v: unknown): v is Obj {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v) as unknown;
  return proto === Object.prototype || proto === null;
}

/** where'da archivedAt aniq yozilmagan bo'lsa — faqat faol variantlar. */
function activeWhere(where: unknown): Obj {
  const w = isPlainObject(where) ? where : {};
  const out = transformWhere(w);
  return "archivedAt" in w ? out : { ...out, archivedAt: null };
}

/** where daraxti: `options` munosabat filtrlari faqat faol variantlar bo'yicha. */
function transformWhere(where: Obj): Obj {
  const out: Obj = {};
  for (const [key, value] of Object.entries(where)) {
    if (key === OPTION_RELATION && isPlainObject(value)) {
      const rel: Obj = {};
      for (const [op, filter] of Object.entries(value)) {
        if (op === "some" || op === "none") rel[op] = activeWhere(filter);
        // every: "barcha FAOL variantlar shartga mos" — arxivdagilar hisobga olinmaydi.
        else if (op === "every") rel[op] = isPlainObject(filter) && "archivedAt" in filter ? transformWhere(filter) : { OR: [{ archivedAt: { not: null } }, transformWhere(isPlainObject(filter) ? filter : {})] };
        else rel[op] = filter;
      }
      out[key] = rel;
    } else if (Array.isArray(value)) {
      out[key] = value.map((v) => (isPlainObject(v) ? transformWhere(v) : v));
    } else if (isPlainObject(value)) {
      out[key] = transformWhere(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** include/select daraxtidagi bitta munosabat argumenti (`true` yoki `{ where, include, select, ... }`). */
function transformRelation(key: string, value: unknown): unknown {
  if (key === OPTION_RELATION) {
    if (value === true) return { where: { archivedAt: null } };
    if (isPlainObject(value)) return transformNested({ ...value, where: activeWhere(value.where) });
    return value;
  }
  if (key === "_count" && isPlainObject(value) && isPlainObject(value.select)) {
    const select: Obj = {};
    for (const [k, v] of Object.entries(value.select)) select[k] = k === OPTION_RELATION ? (v === true ? { where: { archivedAt: null } } : isPlainObject(v) ? { ...v, where: activeWhere(v.where) } : v) : v;
    return { ...value, select };
  }
  return isPlainObject(value) ? transformNested(value) : value;
}

/** include/select/where'li argument obyekti (har qanday chuqurlikda). */
function transformNested(args: Obj): Obj {
  const out: Obj = { ...args };
  for (const k of ["include", "select"] as const) {
    const tree = args[k];
    if (isPlainObject(tree)) {
      const next: Obj = {};
      for (const [key, value] of Object.entries(tree)) next[key] = transformRelation(key, value);
      out[k] = next;
    }
  }
  if (isPlainObject(args.where)) out.where = transformWhere(args.where);
  return out;
}

/** Sof funksiya (testlar uchun ham): bitta Prisma so'rovi argumentlarini filtr bilan qaytaradi. */
export function withActiveOptions(model: string | undefined, operation: string, args: unknown): unknown {
  if (!isPlainObject(args)) {
    return model === "Option" && OPTION_READS.has(operation) ? { where: { archivedAt: null } } : args;
  }
  const out = transformNested(args);
  if (model === "Option" && OPTION_READS.has(operation)) out.where = activeWhere(args.where);
  return out;
}

export const activeOptionsExtension = Prisma.defineExtension({
  name: "active-options",
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        return query(withActiveOptions(model, operation, args) as typeof args);
      },
    },
  },
});

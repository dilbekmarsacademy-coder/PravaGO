import type { Prisma } from "@prisma/client";

// "Biletlar" — yagona manba. Guruh `TestGroup.isTickets` belgisi bilan aniqlanadi (nomga qarab emas).

/** Kabinetga chiqarilgan biletlar (Topic): nashr qilingan, o'chirilmagan, biletlar guruhida. */
export const PUBLISHED_TICKET_WHERE = {
  kind: "collection",
  published: true,
  deletedAt: null,
  group: { isTickets: true, deletedAt: null },
} satisfies Prisma.TopicWhereInput;

/** "1-bilet", "Bilet №12", "12-билет" → 12. Raqam bo'lmasa — null. */
export function ticketNumber(title: string | null | undefined): number | null {
  const m = /(\d+)/.exec(title ?? "");
  return m ? Number(m[1]) : null;
}

/** Biletlar raqami bo'yicha (1, 2, … 10, 11); raqamsizlari oxirida, o'z tartibida. */
export function compareTickets(a: { title: string; sortOrder: number }, b: { title: string; sortOrder: number }): number {
  const na = ticketNumber(a.title);
  const nb = ticketNumber(b.title);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  if (na === null && nb !== null) return 1;
  if (na !== null && nb === null) return -1;
  return a.sortOrder - b.sortOrder;
}

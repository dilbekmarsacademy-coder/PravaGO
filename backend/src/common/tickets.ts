import type { Prisma } from "@prisma/client";
import { toLocalizedText, type LocalizedTextDto } from "./localized-text";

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
export function compareTickets(a: TitledTopic & { sortOrder: number }, b: TitledTopic & { sortOrder: number }): number {
  const na = ticketNumberOf(a);
  const nb = ticketNumberOf(b);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  if (na === null && nb !== null) return 1;
  if (na !== null && nb === null) return -1;
  return a.sortOrder - b.sortOrder;
}

export interface TitledTopic {
  title: string;
  titleCyrl?: string | null;
  titleRu?: string | null;
}

/** Bilet raqami — avval lotin nomidan, bo'lmasa kirill/rus nomidan (tartib tilga bog'liq emas). */
export function ticketNumberOf(t: TitledTopic): number | null {
  return ticketNumber(t.title) ?? ticketNumber(t.titleCyrl) ?? ticketNumber(t.titleRu);
}

/**
 * Bilet nomi uch tilda HAR DOIM bir xil ko'rinishda, raqamdan yasaladi:
 * "12-bilet" / "12-билет" / "Билет 12" (bazada "12-BILET", "Bilet 12" bo'lsa ham). Raqamsiz nom — null.
 */
export function ticketTitles(t: TitledTopic): { uz: string; cyrl: string; ru: string } | null {
  const n = ticketNumberOf(t);
  if (n === null) return null;
  return { uz: `${n}-bilet`, cyrl: `${n}-билет`, ru: `Билет ${n}` };
}

/** Admin paneldagi nom: biletlar guruhida — yagona ko'rinish, qolganlari — bazadagi matnlar. */
export function adminTopicTitle(t: TitledTopic & { group?: { isTickets: boolean } | null }): { uz: string; cyrl: string; ru: string } {
  return (t.group?.isTickets ? ticketTitles(t) : null) ?? { uz: t.title, cyrl: t.titleCyrl ?? "", ru: t.titleRu ?? "" };
}

/**
 * O'quvchiga ko'rinadigan mavzu/to'plam nomi (ichki slug hech qachon emas).
 * Biletlar guruhida — `ticketTitles` (uch tilda bir xil raqam), qolganlari — saqlangan nomlar.
 */
export function topicTitleText(t: TitledTopic & { group?: { isTickets: boolean } | null }): LocalizedTextDto {
  const ticket = t.group?.isTickets ? ticketTitles(t) : null;
  return ticket ?? toLocalizedText(t.titleCyrl ?? t.title, t.titleRu, t.title);
}

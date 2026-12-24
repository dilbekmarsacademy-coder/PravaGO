// Chiqarilgan biletlarni ko'rib chiqish (admin) — backend: admin/tickets/*.

import type { EditableQuestion } from "@/components/admin/question/draft";

export interface TicketQuestion extends EditableQuestion {
  explanationApproved: boolean;
  /** Izoh bor, lekin tasdiqlanmagan — o'quvchiga ko'rinmaydi. */
  explanationHidden: boolean;
  ruMissing: boolean;
  /** Savol kaliti bor, javob kaliti yo'q (javob o'zgargandan keyin tozalangan). */
  answerKeywordMissing: boolean;
  lastEdit: { action: string; at: string; adminName: string | null } | null;
  canUndo: boolean;
}

export interface TicketData {
  ticket: { id: string; slug: string; title: { uz: string; cyrl: string; ru: string }; published: boolean; groupName: string | null };
  items: TicketQuestion[];
}

/** Biletlar guruhidagi raqamlar nazorati: takrorlar, 1 dan eng kattasigacha yetishmayotganlar, raqamsizlar. */
export function ticketNumberIssues(titles: string[]): { duplicates: { number: number; count: number }[]; missing: number[]; unnumbered: string[] } {
  const counts = new Map<number, number>();
  const unnumbered: string[] = [];
  for (const title of titles) {
    const m = /(\d+)/.exec(title);
    if (m) counts.set(Number(m[1]), (counts.get(Number(m[1])) ?? 0) + 1);
    else unnumbered.push(title);
  }
  const max = Math.max(0, ...counts.keys());
  return {
    duplicates: [...counts].filter(([, c]) => c > 1).map(([number, count]) => ({ number, count })).sort((a, b) => a.number - b.number),
    missing: Array.from({ length: max }, (_, i) => i + 1).filter((n) => !counts.has(n)),
    unnumbered,
  };
}

export const TICKET_ACTION_LABEL: Record<string, string> = {
  "ticket.options_edited": "variantlar tahriri",
  "ticket.options_undone": "tahrir bekor qilindi",
  "ticket.explanation_confirmed": "izoh tasdiqlandi",
  "question.updated": "savol tahrirlandi",
  "question.created": "savol yaratildi",
};

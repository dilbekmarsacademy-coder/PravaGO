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

export const TICKET_ACTION_LABEL: Record<string, string> = {
  "ticket.options_edited": "variantlar tahriri",
  "ticket.options_undone": "tahrir bekor qilindi",
  "ticket.explanation_confirmed": "izoh tasdiqlandi",
  "question.updated": "savol tahrirlandi",
  "question.created": "savol yaratildi",
};

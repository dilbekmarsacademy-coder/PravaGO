import { describe, expect, it } from "vitest";
import { ticketNumberIssues } from "./tickets";

describe("ticketNumberIssues", () => {
  it("takror, yetishmayotgan va raqamsiz biletlarni topadi", () => {
    expect(ticketNumberIssues(["1-bilet", "2-bilet", "4-bilet", "4-bilet", "Umumiy"])).toEqual({
      duplicates: [{ number: 4, count: 2 }],
      missing: [3],
      unnumbered: ["Umumiy"],
    });
  });
  it("hammasi joyida yoki bo'sh bo'lsa — ogohlantirish yo'q", () => {
    expect(ticketNumberIssues(["2-bilet", "1-bilet"])).toEqual({ duplicates: [], missing: [], unnumbered: [] });
    expect(ticketNumberIssues([])).toEqual({ duplicates: [], missing: [], unnumbered: [] });
  });
});

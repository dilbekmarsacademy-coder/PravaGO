import { describe, expect, it } from "vitest";
import { formatPhone } from "./phone";
import { formatPhone as adminFormatPhone } from "./admin/format";

describe("formatPhone", () => {
  it("E.164 → guruhlangan, +998 faqat bir marta", () => {
    expect(formatPhone("+998977700001")).toBe("+998 97 770 00 01");
  });
  it("998… va 9 raqam ham bir xil natija", () => {
    expect(formatPhone("998977700001")).toBe("+998 97 770 00 01");
    expect(formatPhone("977700001")).toBe("+998 97 770 00 01");
  });
  it("allaqachon formatlangan raqam ikki marta formatlanmaydi", () => {
    const once = formatPhone("+998977700001");
    expect(formatPhone(once)).toBe(once);
    expect(once.match(/\+998/g)).toHaveLength(1);
  });
  it("bo'sh — chiziqcha, chet el raqami — o'zgarishsiz", () => {
    expect(formatPhone(null)).toBe("—");
    expect(formatPhone("", "")).toBe("");
    expect(formatPhone("+79161234567")).toBe("+79161234567");
  });
  it("admin panel ham shu funksiyadan foydalanadi", () => {
    expect(adminFormatPhone).toBe(formatPhone);
  });
});

import { describe, expect, it } from "vitest";
import { cappedMinutes, formatCountdown, serverOffsetMs } from "./window";

describe("imtihon oynasi (UI)", () => {
  it("qolgan vaqt formati", () => {
    expect(formatCountdown(0)).toBe("00:00:00");
    expect(formatCountdown(-5000)).toBe("00:00:00");
    expect(formatCountdown(59_999)).toBe("00:00:59");
    expect(formatCountdown(3 * 3600_000 + 15 * 60_000 + 9_000)).toBe("03:15:09");
    expect(formatCountdown(2 * 86_400_000 + 3600_000)).toBe("2 kun 01:00:00");
  });

  it("server soati farqi", () => {
    expect(serverOffsetMs("2026-12-23T07:00:10.000Z", Date.parse("2026-12-23T07:00:00.000Z"))).toBe(10_000);
    expect(serverOffsetMs(undefined)).toBe(0);
    expect(serverOffsetMs("xato")).toBe(0);
  });

  it("dushanba 22:00 gacha to'liq vaqt qolmagan bo'lsa — qolgan daqiqalar", () => {
    const closes = "2026-12-28T17:00:00.000Z"; // 22:00 Toshkent
    expect(cappedMinutes(closes, 25, Date.parse("2026-12-28T16:50:00.000Z"))).toBe(10);
    expect(cappedMinutes(closes, 25, Date.parse("2026-12-28T16:35:00.000Z"))).toBeNull();
    expect(cappedMinutes(closes, 45, Date.parse("2026-12-28T16:35:00.000Z"))).toBe(25);
    expect(cappedMinutes(null, 25, Date.now())).toBeNull();
  });
});

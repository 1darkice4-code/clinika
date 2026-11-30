import { describe, expect, it } from "vitest";
import {
  dayRange,
  endOfLocalDay,
  monthKeyOf,
  monthLabel,
  monthRange,
  parseMonthKey,
  shiftMonth
} from "@/domain/finance/period";

const tz = "Asia/Chita";

describe("clinic periods", () => {
  it("uses the clinic month, not the UTC month", () => {
    // 2026-11-30 20:00 UTC is already 1 December in Chita (UTC+9).
    expect(monthKeyOf(new Date("2026-11-30T20:00:00Z"), tz)).toBe("2026-12");
  });

  it("builds month and day ranges in local time", () => {
    const month = monthRange("2026-12", tz);
    expect(month.startUtc.toISOString()).toBe("2026-11-30T15:00:00.000Z");
    expect(month.endUtc.toISOString()).toBe("2026-12-31T15:00:00.000Z");
    const day = dayRange("2026-12-31", tz);
    expect(day.startUtc.toISOString()).toBe("2026-12-30T15:00:00.000Z");
    expect(day.endUtc.toISOString()).toBe("2026-12-31T15:00:00.000Z");
    expect(endOfLocalDay("2026-12-31", tz).toISOString()).toBe("2026-12-31T14:59:59.999Z");
  });

  it("shifts, parses and labels months", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(parseMonthKey("2026-13", "2026-11")).toBe("2026-11");
    expect(parseMonthKey("2026-02", "2026-11")).toBe("2026-02");
    expect(monthLabel("2026-11")).toBe("ноябрь 2026");
  });
});

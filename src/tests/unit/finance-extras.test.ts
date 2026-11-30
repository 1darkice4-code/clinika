import { describe, expect, it } from "vitest";
import { breakdown, percent } from "@/domain/analytics/month-report";
import { toExcelCsv } from "@/domain/finance/accountant-export";

describe("month analytics helpers", () => {
  it("groups visits by name with counts and sums, biggest first", () => {
    const rows = breakdown(
      [
        { name: "Подмышки", value: 1490 },
        { name: "Голени", value: 2690 },
        { name: "Подмышки", value: 1043 }
      ],
      (item) => item.name,
      (item) => item.value
    );
    expect(rows).toEqual([
      { name: "Голени", count: 1, value: 2690 },
      { name: "Подмышки", count: 2, value: 2533 }
    ]);
  });

  it("returns percentages only when there is a base", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBeNull();
  });
});

describe("accountant CSV", () => {
  it("opens in Russian Excel: BOM, semicolons, quoted text", () => {
    const csv = toExcelCsv([{ Клиент: "Иванова; Анна", Сумма: "1490" }], ["Клиент", "Сумма"]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("Клиент;Сумма");
    expect(csv).toContain('"Иванова; Анна";1490');
  });
});

import { describe, expect, it } from "vitest";
import { dailyReportText, weeklyReportText, weekRangeLabel } from "@/domain/reports/owner-report";

const nbsp = (text: string) => text.replace(/ /g, " ");

describe("owner report texts", () => {
  it("summarises the day", () => {
    const text = nbsp(
      dailyReportText({
        dateLabel: "пн, 30 ноября",
        completed: 5,
        noShows: 1,
        cancelled: 2,
        revenue: 24500,
        byMethod: [
          { label: "Наличные", amount: 20000 },
          { label: "Карта", amount: 4500 }
        ],
        debt: 3200,
        debtVisits: 2,
        newLeads: 3,
        newClients: 2,
        tomorrow: 6,
        laserLoad: 0.42
      })
    );
    expect(text).toContain("итоги дня, пн, 30 ноября");
    expect(text).toContain("Визиты: оказано 5, неявки 1, отмены 2");
    expect(text).toContain("Выручка: 24 500 ₽ (наличные 20 000 ₽, карта 4 500 ₽)");
    expect(text).toContain("Долги за визиты: 3 200 ₽ (визитов: 2)");
    expect(text).toContain("Записей на завтра: 6");
    expect(text).toContain("Загрузка лазера на 7 дней: 42%");
  });

  it("says when there are no debts and no laser schedule", () => {
    const text = dailyReportText({
      dateLabel: "вт, 1 декабря",
      completed: 0,
      noShows: 0,
      cancelled: 0,
      revenue: 0,
      byMethod: [],
      debt: 0,
      debtVisits: 0,
      newLeads: 0,
      newClients: 0,
      tomorrow: 0,
      laserLoad: null
    });
    expect(text).toContain("Долги за визиты: нет");
    expect(text).not.toContain("Загрузка лазера");
  });

  it("compares the week with the previous one", () => {
    const base = {
      rangeLabel: "23 ноября — 29 ноября",
      revenue: 120400,
      previousRevenue: 98000,
      expenses: 35000,
      profit: 85400,
      completed: 28,
      noShows: 2,
      newClients: 9,
      byChannel: [
        { name: "Яндекс Карты", count: 4 },
        { name: "2ГИС", count: 2 }
      ],
      packagesSold: 2,
      packagesAmount: 15600,
      courseDue: 7
    };
    const text = nbsp(weeklyReportText(base));
    expect(text).toContain("Выручка: 120 400 ₽ (+23% к прошлой неделе)");
    expect(text).toContain("Расходы: 35 000 ₽ · прибыль: 85 400 ₽");
    expect(text).toContain("Новые клиенты: 9 (Яндекс Карты 4, 2ГИС 2)");
    expect(text).toContain("Абонементов продано: 2 на 15 600 ₽");
    expect(nbsp(weeklyReportText({ ...base, revenue: 49000 }))).toContain(
      "(−50% к прошлой неделе)"
    );
    expect(weeklyReportText({ ...base, previousRevenue: 0 })).not.toContain("к прошлой неделе");
  });

  it("labels the week compactly", () => {
    expect(weekRangeLabel("2026-11-23")).toBe("23–29 ноября");
    expect(weekRangeLabel("2026-11-30")).toBe("30 ноября — 6 декабря");
  });
});

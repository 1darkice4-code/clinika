import { describe, expect, it } from "vitest";
import {
  averageUnitCost,
  expiringBatches,
  stockLevel,
  stockStatus
} from "@/domain/inventory/stock";
import { payrollLine, visitValue } from "@/domain/payroll/payroll";
import { whatsappLink, smsLink, telLink } from "@/domain/client/contact-links";
import { parseReviewLinks, reviewRequestText } from "@/domain/retention/messages";

describe("stock", () => {
  const movements = [
    { delta: 100, unitCost: 150, expiresAt: new Date("2027-01-10T00:00:00Z") },
    { delta: -30, unitCost: null, expiresAt: null },
    { delta: 50, unitCost: 120, expiresAt: new Date("2027-06-01T00:00:00Z") }
  ];

  it("sums levels and classifies status", () => {
    expect(stockLevel(movements)).toBe(120);
    expect(stockStatus(0, 10)).toBe("OUT");
    expect(stockStatus(5, 10)).toBe("LOW");
    expect(stockStatus(50, 10)).toBe("OK");
  });

  it("finds expiring batches and weighted unit cost", () => {
    expect(expiringBatches(movements, new Date("2026-12-20T00:00:00Z"), 30)).toHaveLength(1);
    expect(averageUnitCost(movements)).toBe(140);
    expect(averageUnitCost([{ delta: -1, unitCost: null }])).toBeNull();
  });
});

describe("payroll", () => {
  it("values visits and computes commission", () => {
    expect(visitValue({ priceAtBooking: 2690, discountAmount: 690, package: null })).toBe(2000);
    expect(
      visitValue({
        priceAtBooking: 2690,
        discountAmount: 0,
        package: { price: 13800, totalSessions: 6 }
      })
    ).toBe(2300);
    expect(payrollLine({ commissionPercent: 20, salaryFixed: 30000, revenue: 100000 })).toEqual({
      commission: 20000,
      total: 50000
    });
  });
});

describe("contact links and review messages", () => {
  it("builds messenger links from any phone format", () => {
    expect(whatsappLink("8 (914) 480-10-35", "Привет")).toBe(
      "https://wa.me/79144801035?text=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82"
    );
    expect(telLink("+7 914 480 1035")).toBe("tel:+79144801035");
    expect(smsLink("9144801035")).toBe("sms:+79144801035");
    expect(whatsappLink("123")).toBeNull();
  });

  it("parses review links and mentions only configured ones", () => {
    const links = parseReviewLinks({ yandex: "https://yandex.ru/maps/org/1", twoGis: "", junk: 1 });
    expect(links).toEqual({
      yandex: "https://yandex.ru/maps/org/1",
      twoGis: null,
      prodoctorov: null
    });
    const text = reviewRequestText("Анна", links);
    expect(text).toContain("Яндекс Карты: https://yandex.ru/maps/org/1");
    expect(text).not.toContain("2ГИС");
  });
});

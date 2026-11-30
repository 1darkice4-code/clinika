import { describe, expect, it } from "vitest";
import {
  appointmentBalance,
  appointmentCharge,
  averageCheck,
  formatRub,
  netPaid,
  profitAndLoss,
  totalsByMethod
} from "@/domain/finance/money";

const voided = new Date("2026-11-01T10:00:00Z");

describe("payments", () => {
  it("nets refunds and ignores voided operations", () => {
    expect(
      netPaid([
        { kind: "PAYMENT", amount: 3000 },
        { kind: "REFUND", amount: 500 },
        { kind: "PAYMENT", amount: 999, voidedAt: voided }
      ])
    ).toBe(2500);
  });

  it("charges price minus discount, nothing for package visits", () => {
    expect(
      appointmentCharge({ priceAtBooking: 2690, discountAmount: 807, coveredByPackage: false })
    ).toBe(1883);
    expect(
      appointmentCharge({ priceAtBooking: 2690, discountAmount: 9999, coveredByPackage: false })
    ).toBe(0);
    expect(
      appointmentCharge({ priceAtBooking: 2690, discountAmount: 0, coveredByPackage: true })
    ).toBe(0);
    expect(
      appointmentCharge({ priceAtBooking: null, discountAmount: 0, coveredByPackage: false })
    ).toBe(0);
  });

  it("derives payment state from charge and paid amount", () => {
    const base = { priceAtBooking: 1490, discountAmount: 0, coveredByPackage: false };
    expect(appointmentBalance({ ...base, payments: [] }).state).toBe("UNPAID");
    expect(
      appointmentBalance({ ...base, payments: [{ kind: "PAYMENT", amount: 500 }] })
    ).toMatchObject({
      state: "PARTIAL",
      due: 990
    });
    expect(
      appointmentBalance({ ...base, payments: [{ kind: "PAYMENT", amount: 1490 }] }).state
    ).toBe("PAID");
    expect(
      appointmentBalance({ ...base, payments: [{ kind: "PAYMENT", amount: 2000 }] })
    ).toMatchObject({
      state: "OVERPAID",
      due: -510
    });
    expect(appointmentBalance({ ...base, coveredByPackage: true, payments: [] }).state).toBe(
      "FREE"
    );
  });

  it("totals by method and builds profit and loss", () => {
    const payments = [
      { kind: "PAYMENT" as const, method: "CASH" as const, amount: 1000 },
      { kind: "PAYMENT" as const, method: "CARD" as const, amount: 2500 },
      { kind: "REFUND" as const, method: "CARD" as const, amount: 500 },
      { kind: "PAYMENT" as const, method: "CASH" as const, amount: 700, voidedAt: voided }
    ];
    expect(totalsByMethod(payments)).toMatchObject({ CASH: 1000, CARD: 2000, TRANSFER: 0 });
    const pnl = profitAndLoss({
      payments,
      expenses: [
        { category: "RENT", amount: 1200 },
        { category: "MARKETING", amount: 300 }
      ]
    });
    expect(pnl).toMatchObject({
      revenue: 3500,
      refunds: 500,
      net: 3000,
      expenses: 1500,
      profit: 1500
    });
    expect(pnl.expensesByCategory.RENT).toBe(1200);
  });

  it("formats rubles and averages", () => {
    expect(formatRub(12345).replace(/\s/g, " ")).toBe("12 345 ₽");
    expect(formatRub(-500)).toBe("−500 ₽");
    expect(averageCheck(10000, 3)).toBe(3333);
    expect(averageCheck(100, 0)).toBe(0);
  });
});

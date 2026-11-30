import { describe, expect, it } from "vitest";
import {
  checkPromo,
  describePromo,
  normalizePromoCode,
  promoDiscount,
  type PromoRule
} from "@/domain/promo/promo-code";

const rule: PromoRule = {
  discountType: "PERCENT",
  discountValue: 30,
  validFrom: new Date("2026-12-01T00:00:00Z"),
  validTo: new Date("2027-02-28T14:59:59Z"),
  maxUses: 50,
  onlyNewClients: true,
  isActive: true
};

describe("promo codes", () => {
  it("normalizes codes", () => {
    expect(normalizePromoCode("  zima 30 ")).toBe("ZIMA30");
  });

  it("computes rounded discounts that never exceed the price", () => {
    expect(promoDiscount(1490, rule)).toBe(447);
    expect(promoDiscount(1000, { discountType: "FIXED", discountValue: 1500 })).toBe(1000);
    expect(promoDiscount(0, rule)).toBe(0);
  });

  it("validates activity, dates, limits and new-client rule", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    expect(checkPromo(rule, { now, usedCount: 0, isNewClient: true })).toEqual({ ok: true });
    expect(
      checkPromo({ ...rule, isActive: false }, { now, usedCount: 0, isNewClient: true }).ok
    ).toBe(false);
    expect(
      checkPromo(rule, { now: new Date("2026-11-30T00:00:00Z"), usedCount: 0, isNewClient: true })
        .ok
    ).toBe(false);
    expect(
      checkPromo(rule, { now: new Date("2027-03-01T00:00:00Z"), usedCount: 0, isNewClient: true })
        .ok
    ).toBe(false);
    expect(checkPromo(rule, { now, usedCount: 50, isNewClient: true }).ok).toBe(false);
    expect(checkPromo(rule, { now, usedCount: 0, isNewClient: false })).toEqual({
      ok: false,
      reason: "Промокод только для новых клиентов"
    });
  });

  it("describes the discount", () => {
    expect(describePromo(rule)).toBe("−30%");
    expect(describePromo({ discountType: "FIXED", discountValue: 500 })).toBe("−500 ₽");
  });
});

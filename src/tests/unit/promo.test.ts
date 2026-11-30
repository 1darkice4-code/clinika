import { describe, expect, it } from "vitest";
import {
  CURRENT_PROMO,
  isPromoActive,
  promoBookingHref,
  promoOffers,
  sitePromoDiscount
} from "@/domain/promo/current-promo";
import { LASER_COMBOS, comboRegularPrice } from "@/domain/service/laser-combo";
import { LASER_SERVICES } from "@/domain/service/current-price-list";
import { CODE_PRICE_CATALOG } from "@/domain/service/price-catalog";

describe("laser combos", () => {
  it("are cheaper than their zones booked separately", () => {
    for (const combo of LASER_COMBOS) {
      expect(combo.price).toBeLessThan(comboRegularPrice(combo));
    }
  });

  it("only use zones from the price list", () => {
    const slugs = new Set<string>(LASER_SERVICES.map((zone) => zone.slug));
    for (const combo of LASER_COMBOS) expect(combo.zoneSlugs.every((slug) => slugs.has(slug))).toBe(true);
  });
});

describe("current promo", () => {
  it("is active through the last day in Chita time and off right after", () => {
    expect(isPromoActive(new Date(`${CURRENT_PROMO.lastDay}T23:59:00+09:00`))).toBe(true);
    expect(isPromoActive(new Date(`${CURRENT_PROMO.lastDay}T23:59:59+09:00`))).toBe(true);
    const nextDay = new Date(`${CURRENT_PROMO.lastDay}T23:59:59+09:00`);
    nextDay.setSeconds(nextDay.getSeconds() + 1);
    expect(isPromoActive(nextDay)).toBe(false);
  });

  it("builds booking links that carry the promo code", () => {
    expect(promoBookingHref({ service: "laser-full-body" })).toBe(
      `/booking?booking=laser&promo=${CURRENT_PROMO.code}&service=laser-full-body`
    );
    expect(promoOffers(CODE_PRICE_CATALOG).every((offer) => offer.bookingNote.length > 0)).toBe(true);
  });
});

describe("site promo discount for the first laser session", () => {
  const during = new Date(`${CURRENT_PROMO.lastDay}T12:00:00+09:00`);
  const base = {
    campaign: CURRENT_PROMO.code,
    price: 1490,
    isLaserZone: true,
    hadLaserVisit: false,
    now: during
  };

  it("takes the promo percent off a laser zone for a first-time laser client", () => {
    expect(sitePromoDiscount(base)).toBe(
      Math.round((1490 * CURRENT_PROMO.firstSessionDiscountPercent) / 100)
    );
  });

  it("does not apply without the promo link, after the promo, to combos or returning clients", () => {
    expect(sitePromoDiscount({ ...base, campaign: undefined })).toBe(0);
    expect(sitePromoDiscount({ ...base, campaign: "other" })).toBe(0);
    expect(sitePromoDiscount({ ...base, now: new Date(`${CURRENT_PROMO.lastDay}T23:59:59+09:00`) })).toBeGreaterThan(0);
    expect(sitePromoDiscount({ ...base, now: new Date("2099-01-01T00:00:00Z") })).toBe(0);
    expect(sitePromoDiscount({ ...base, isLaserZone: false })).toBe(0);
    expect(sitePromoDiscount({ ...base, hadLaserVisit: true })).toBe(0);
    expect(sitePromoDiscount({ ...base, price: null })).toBe(0);
  });

  it("uses the terms it is given", () => {
    expect(
      sitePromoDiscount({
        ...base,
        campaign: "winter",
        promo: { code: "winter", lastDay: "2099-12-31", firstSessionDiscountPercent: 20 }
      })
    ).toBe(298);
  });
});

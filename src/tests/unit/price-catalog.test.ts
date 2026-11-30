import { describe, expect, it } from "vitest";
import { resolvePriceTokens } from "@/content/laser-zones/build";
import { CURRENT_PROMO, promoOffers } from "@/domain/promo/current-promo";
import { LASER_SERVICES } from "@/domain/service/current-price-list";
import { comboRegularPrice, LASER_COMBO } from "@/domain/service/laser-combo";
import {
  assertPriceFieldsUnchanged,
  priceUpdateData,
  serviceKind
} from "@/domain/service/price-admin.service";
import {
  buildPriceCatalog,
  catalogBotulinumRange,
  CODE_PRICE_CATALOG,
  promoRunning,
  type CatalogServiceRow
} from "@/domain/service/price-catalog";

function row(slug: string, changes: Partial<CatalogServiceRow> = {}): CatalogServiceRow {
  return {
    slug,
    priceExact: 1000,
    priceFrom: null,
    durationMinutes: 30,
    coursePrice4: 3600,
    coursePrice6: 5100,
    coursePrice10: 8000,
    isActive: true,
    deletedAt: null,
    ...changes
  };
}

describe("price catalog", () => {
  it("matches the code price list when the database has no rows", () => {
    expect(CODE_PRICE_CATALOG.laserServices.map((zone) => [zone.slug, zone.prices])).toEqual(
      LASER_SERVICES.map((zone) => [zone.slug, zone.prices])
    );
    expect(CODE_PRICE_CATALOG.combo.price).toBe(LASER_COMBO.price);
    expect(CODE_PRICE_CATALOG.promo).toEqual({ ...CURRENT_PROMO, isActive: true });
  });

  it("takes prices, course prices, duration and visibility from the database", () => {
    const catalog = buildPriceCatalog(
      [
        row("laser-underarms", { priceExact: 1590, coursePrice6: 8500, durationMinutes: 20 }),
        row("laser-chin", { isActive: false }),
        row("laser-bikini-underarms", {
          priceExact: 3290,
          coursePrice4: null,
          coursePrice6: null,
          coursePrice10: null
        }),
        row("cosmetologist-consultation", {
          priceExact: 2500,
          coursePrice4: null,
          coursePrice6: null,
          coursePrice10: null
        })
      ],
      null
    );
    const underarms = catalog.laserServices.find((zone) => zone.slug === "laser-underarms")!;
    expect(underarms.prices).toEqual({ one: 1590, four: 3600, six: 8500, ten: 8000 });
    expect(underarms.durationMinutes).toBe(20);

    // Скрытая зона остаётся в поиске по slug, но не попадает в прайс для сайта.
    expect(catalog.laserServices.find((zone) => zone.slug === "laser-chin")?.visible).toBe(false);
    expect(
      catalog.laserGroups.flatMap((group) => group.items).some((zone) => zone.slug === "laser-chin")
    ).toBe(false);

    // Комплекс: своя цена из базы, «было» — сумма зон по ценам из базы.
    expect(catalog.combo.price).toBe(3290);
    expect(comboRegularPrice(catalog.combo, catalog.laserServices)).toBe(
      comboRegularPrice(LASER_COMBO) - 1490 + 1590
    );
    expect(catalog.consultations[0]!.priceExact).toBe(2500);
  });

  it("uses the promo from the database and stops it when switched off or over", () => {
    const promo = {
      code: "winter",
      name: "Зима",
      lastDay: "2027-01-31",
      firstSessionDiscountPercent: 20,
      referralDiscountPercent: 10,
      isActive: true
    };
    const catalog = buildPriceCatalog([], promo);
    expect(catalog.promo).toEqual(promo);
    expect(promoRunning(promo, new Date("2027-01-31T14:00:00Z"))).toBe(true);
    expect(promoRunning(promo, new Date("2027-01-31T15:00:00Z"))).toBe(false);
    expect(promoRunning({ ...promo, isActive: false }, new Date("2026-12-01T00:00:00Z"))).toBe(
      false
    );
    expect(promoOffers(catalog)[0]!.cta?.href).toContain("promo=winter");
    expect(promoOffers(catalog)[0]!.badge).toBe("−20%");
  });

  it("computes the botulinum range from the brand list", () => {
    const range = catalogBotulinumRange(CODE_PRICE_CATALOG, "hyperhidrosis");
    expect(range.min).toBeLessThanOrEqual(range.max);
  });
});

describe("price tokens in zone page texts", () => {
  it("replaces single and summed zone prices", () => {
    const zones = CODE_PRICE_CATALOG.laserServices;
    const one = (slug: string) => zones.find((zone) => zone.slug === slug)!.prices.one;
    const text = resolvePriceTokens(
      "{price:laser-full-arms:one} против {price:laser-shoulders+laser-forearms:one}",
      zones
    ).replace(/ /g, " ");
    expect(text).toBe(
      `${one("laser-full-arms").toLocaleString("ru-RU").replace(/ /g, " ")} ₽ против ${(one("laser-shoulders") + one("laser-forearms")).toLocaleString("ru-RU").replace(/ /g, " ")} ₽`
    );
    expect(() => resolvePriceTokens("{price:laser-nope:one}", zones)).toThrow(/Нет зоны/);
  });
});

describe("price editing rules", () => {
  const base = {
    priceExact: 1490,
    priceFrom: null,
    durationMinutes: 15,
    coursePrice4: 5600,
    coursePrice6: 8000,
    coursePrice10: 12000,
    isActive: true
  };

  it("knows which part of the price list a service belongs to", () => {
    expect(serviceKind("laser-underarms")).toBe("laser");
    expect(serviceKind("laser-full-body")).toBe("combo");
    expect(serviceKind("cosmetologist-consultation")).toBe("cosmetology");
    expect(serviceKind("massage")).toBeNull();
  });

  it("requires course prices for laser zones and drops them elsewhere", () => {
    expect(() => priceUpdateData("laser", { ...base, coursePrice10: null })).toThrow(/10 сеансов/);
    expect(() => priceUpdateData("laser", { ...base, priceExact: null })).toThrow(/цену сеанса/);
    expect(priceUpdateData("combo", base)).toMatchObject({ coursePrice4: null, priceFrom: null });
    expect(
      priceUpdateData("cosmetology", { ...base, priceExact: null, priceFrom: 150 })
    ).toMatchObject({
      priceFrom: 150,
      coursePrice6: null
    });
  });

  it("keeps price fields in the general service editor for the owner only", () => {
    const admin = {
      id: "a",
      email: "",
      name: "",
      roles: ["ADMIN"],
      permissions: ["content.write"]
    };
    const owner = { ...admin, roles: ["OWNER"], permissions: ["content.write", "prices.write"] };
    const before = { priceExact: 1490, priceFrom: null, durationMinutes: 15, isActive: true };
    expect(() =>
      assertPriceFieldsUnchanged(admin, before, { priceExact: 1490, name: "x" } as never)
    ).not.toThrow();
    expect(() => assertPriceFieldsUnchanged(admin, before, { priceExact: 990 })).toThrow(
      /владелец/
    );
    expect(() => assertPriceFieldsUnchanged(admin, before, { isActive: false })).toThrow(
      /владелец/
    );
    expect(() => assertPriceFieldsUnchanged(owner, before, { priceExact: 990 })).not.toThrow();
  });
});

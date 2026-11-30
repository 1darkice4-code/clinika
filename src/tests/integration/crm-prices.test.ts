import { afterAll, describe, expect, it } from "vitest";
import { updateServicePrice, updateSitePromo } from "@/domain/service/price-admin.service";
import { loadPriceCatalog } from "@/domain/service/price-catalog";
import { prisma } from "@/lib/prisma";

// Правка цен в CRM: сайт и запись сразу видят новую цену, описания пересобираются.
describe.skipIf(!process.env.DATABASE_URL)("crm prices", () => {
  const zoneSlug = "laser-abdomen";
  const restore: (() => Promise<unknown>)[] = [];

  afterAll(async () => {
    for (const step of restore.reverse()) await step();
  });

  it("updates a laser zone everywhere and rebuilds its description", async () => {
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const zone = await prisma.service.findUniqueOrThrow({ where: { slug: zoneSlug } });
    restore.push(() =>
      prisma.service.update({
        where: { id: zone.id },
        data: {
          priceExact: zone.priceExact,
          coursePrice4: zone.coursePrice4,
          coursePrice6: zone.coursePrice6,
          coursePrice10: zone.coursePrice10,
          durationMinutes: zone.durationMinutes,
          isActive: zone.isActive,
          shortDescription: zone.shortDescription,
          fullDescription: zone.fullDescription
        }
      })
    );

    await updateServicePrice(
      zone.id,
      {
        priceExact: (zone.priceExact ?? 0) + 110,
        priceFrom: null,
        durationMinutes: zone.durationMinutes,
        coursePrice4: zone.coursePrice4,
        coursePrice6: (zone.coursePrice6 ?? 0) + 300,
        coursePrice10: zone.coursePrice10,
        isActive: true
      },
      staff.id
    );

    const catalog = await loadPriceCatalog();
    const updated = catalog.laserServices.find((item) => item.slug === zoneSlug)!;
    expect(updated.prices.one).toBe((zone.priceExact ?? 0) + 110);
    expect(updated.prices.six).toBe((zone.coursePrice6 ?? 0) + 300);
    const saved = await prisma.service.findUniqueOrThrow({ where: { id: zone.id } });
    expect(saved.shortDescription).toContain(`1 сеанс — ${(zone.priceExact ?? 0) + 110} ₽`);
    const audit = await prisma.auditLog.findFirst({
      where: { entityId: zone.id, action: "price.update" },
      orderBy: { createdAt: "desc" }
    });
    expect(audit?.description).toContain("цена:");
  });

  it("refuses a combo price that is not cheaper than its zones", async () => {
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const combo = await prisma.service.findUniqueOrThrow({
      where: { slug: "laser-bikini-underarms" }
    });
    await expect(
      updateServicePrice(
        combo.id,
        {
          priceExact: 1_000_000,
          priceFrom: null,
          durationMinutes: combo.durationMinutes,
          coursePrice4: null,
          coursePrice6: null,
          coursePrice10: null,
          isActive: true
        },
        staff.id
      )
    ).rejects.toThrow(/меньше суммы зон/);
  });

  it("changes the promo terms shown on the site", async () => {
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const before = await prisma.sitePromo.findFirst({ orderBy: { updatedAt: "desc" } });
    if (before) {
      restore.push(() =>
        prisma.sitePromo.update({
          where: { id: before.id },
          data: {
            name: before.name,
            lastDay: before.lastDay,
            firstSessionDiscountPercent: before.firstSessionDiscountPercent,
            referralDiscountPercent: before.referralDiscountPercent,
            isActive: before.isActive
          }
        })
      );
    }
    // Проценты не трогаем: параллельный тест записи с сайта считает скидку по ним.
    await updateSitePromo(
      {
        name: "Тестовая акция",
        lastDay: "2030-03-31",
        firstSessionDiscountPercent: before?.firstSessionDiscountPercent ?? 30,
        referralDiscountPercent: before?.referralDiscountPercent ?? 15,
        isActive: true
      },
      staff.id
    );
    const { promo } = await loadPriceCatalog();
    expect(promo).toMatchObject({ name: "Тестовая акция", lastDay: "2030-03-31" });
  });
});

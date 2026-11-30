import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { CURRENT_PROMO, isPromoActive } from "@/domain/promo/current-promo";
import {
  BOTULINUM_CATEGORY,
  BOTULINUM_PUBLIC_SERVICES,
  BOTULINUM_SERVICES,
  CONSULTATION_CATEGORY,
  CONSULTATION_SERVICES,
  CONTOUR_CATEGORY,
  CONTOUR_SERVICES,
  LASER_PRICE_GROUPS,
  LASER_SHAVING_PRICE,
  PUBLIC_HIDDEN_SERVICE_SLUGS,
  type CosmetologyPriceItem,
  type LaserPriceItem
} from "./current-price-list";
import { LASER_COMBO, LASER_COMBOS, LASER_FULL_BODY_COMBO, type LaserCombo } from "./laser-combo";

/**
 * Прайс для сайта, записи и ботов. Структура (группы, зоны, порядок, тексты) задана в коде,
 * а цены, курсы, длительности, видимость и условия акции владелец правит в CRM — они
 * берутся из базы и накладываются на структуру по slug услуги.
 */

export type CatalogServiceRow = {
  slug: string;
  priceExact: number | null;
  priceFrom: number | null;
  durationMinutes: number;
  coursePrice4: number | null;
  coursePrice6: number | null;
  coursePrice10: number | null;
  isActive: boolean;
  deletedAt: Date | null;
};

export type PromoTerms = {
  code: string;
  name: string;
  /** Последний день включительно, «ГГГГ-ММ-ДД» по времени Читы. */
  lastDay: string;
  firstSessionDiscountPercent: number;
  referralDiscountPercent: number;
  isActive: boolean;
};

export type LaserZone = LaserPriceItem & { group: string; visible: boolean };
export type CatalogLaserGroup = { name: string; items: LaserZone[] };
export type CatalogItem = CosmetologyPriceItem & { visible: boolean };
export type CatalogGroup = {
  slug: string;
  name: string;
  description: string;
  items: CatalogItem[];
};
export type CatalogCombo = LaserCombo & { durationMinutes: number; visible: boolean };

export type PriceCatalog = {
  /** Группы зон лазера — только зоны, показанные на сайте. */
  laserGroups: CatalogLaserGroup[];
  /** Все зоны лазера, включая скрытые: для поиска по slug. */
  laserServices: LaserZone[];
  consultations: CatalogItem[];
  /** Брендовые позиции ботулинотерапии — в CRM и для диапазонов цен, на сайте не показываются. */
  botulinum: CatalogItem[];
  botulinumPublic: CatalogItem[];
  contour: CatalogItem[];
  cosmetologyGroups: CatalogGroup[];
  /** Прайс косметологии для сайта: без скрытых услуг. */
  publicCosmetologyGroups: CatalogGroup[];
  combos: CatalogCombo[];
  /** «Глубокое бикини + подмышки». */
  combo: CatalogCombo;
  /** «Всё тело». */
  fullBodyCombo: CatalogCombo;
  promo: PromoTerms;
  shavingPrice: number;
};

export const DEFAULT_PROMO_TERMS: PromoTerms = { ...CURRENT_PROMO, isActive: true };

const isVisible = (row: CatalogServiceRow | undefined) =>
  row ? row.isActive && row.deletedAt === null : true;

function overlayItem(item: CosmetologyPriceItem, row: CatalogServiceRow | undefined): CatalogItem {
  if (!row) return { ...item, priceFrom: item.priceFrom ?? null, visible: true };
  return {
    ...item,
    priceExact: row.priceExact,
    priceFrom: row.priceFrom,
    durationMinutes: row.durationMinutes,
    visible: isVisible(row)
  };
}

function overlayZone(
  item: LaserPriceItem,
  group: string,
  row: CatalogServiceRow | undefined
): LaserZone {
  return {
    ...item,
    group,
    durationMinutes: row?.durationMinutes ?? item.durationMinutes,
    prices: {
      one: row?.priceExact ?? item.prices.one,
      four: row?.coursePrice4 ?? item.prices.four,
      six: row?.coursePrice6 ?? item.prices.six,
      ten: row?.coursePrice10 ?? item.prices.ten
    },
    visible: isVisible(row)
  };
}

/** Чистая сборка прайса: строки услуг и акции из базы поверх структуры из кода. */
export function buildPriceCatalog(
  rows: readonly CatalogServiceRow[],
  promo: (Omit<PromoTerms, "isActive"> & { isActive: boolean }) | null
): PriceCatalog {
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  const overlayAll = (items: readonly CosmetologyPriceItem[]) =>
    items.map((item) => overlayItem(item, bySlug.get(item.slug)));

  const laserServices = LASER_PRICE_GROUPS.flatMap((group) =>
    group.items.map((item) => overlayZone(item, group.name, bySlug.get(item.slug)))
  );
  const laserGroups = LASER_PRICE_GROUPS.map((group) => ({
    name: group.name,
    items: laserServices.filter((zone) => zone.group === group.name && zone.visible)
  })).filter((group) => group.items.length > 0);

  const consultations = overlayAll(CONSULTATION_SERVICES);
  const botulinumPublic = overlayAll(BOTULINUM_PUBLIC_SERVICES);
  const botulinum = overlayAll(BOTULINUM_SERVICES);
  const contour = overlayAll(CONTOUR_SERVICES);
  const cosmetologyGroups: CatalogGroup[] = [
    { ...CONSULTATION_CATEGORY, items: consultations },
    { ...BOTULINUM_CATEGORY, items: [...botulinumPublic, ...botulinum] },
    { ...CONTOUR_CATEGORY, items: contour }
  ];
  const publicCosmetologyGroups = cosmetologyGroups.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.visible && !PUBLIC_HIDDEN_SERVICE_SLUGS.has(item.slug))
  }));

  const combos = LASER_COMBOS.map((combo) => {
    const row = bySlug.get(combo.slug);
    return {
      ...combo,
      price: row?.priceExact ?? combo.price,
      durationMinutes:
        row?.durationMinutes ??
        combo.zoneSlugs.reduce(
          (sum, slug) =>
            sum + (laserServices.find((zone) => zone.slug === slug)?.durationMinutes ?? 0),
          0
        ),
      visible: isVisible(row)
    };
  });

  return {
    laserGroups,
    laserServices,
    consultations,
    botulinum,
    botulinumPublic,
    contour,
    cosmetologyGroups,
    publicCosmetologyGroups,
    combos,
    combo: combos.find((combo) => combo.slug === LASER_COMBO.slug)!,
    fullBodyCombo: combos.find((combo) => combo.slug === LASER_FULL_BODY_COMBO.slug)!,
    promo: promo
      ? {
          code: promo.code,
          name: promo.name,
          lastDay: promo.lastDay,
          firstSessionDiscountPercent: promo.firstSessionDiscountPercent,
          referralDiscountPercent: promo.referralDiscountPercent,
          isActive: promo.isActive
        }
      : DEFAULT_PROMO_TERMS,
    shavingPrice: LASER_SHAVING_PRICE
  };
}

/** Прайс из кода без базы — для тестов и как запасной вариант. */
export const CODE_PRICE_CATALOG = buildPriceCatalog([], null);

/** Все slug услуг, которые есть в прайсе. */
export const CATALOG_SLUGS: readonly string[] = [
  ...LASER_PRICE_GROUPS.flatMap((group) => group.items.map((item) => item.slug)),
  ...CONSULTATION_SERVICES.map((item) => item.slug),
  ...BOTULINUM_PUBLIC_SERVICES.map((item) => item.slug),
  ...BOTULINUM_SERVICES.map((item) => item.slug),
  ...CONTOUR_SERVICES.map((item) => item.slug),
  ...LASER_COMBOS.map((combo) => combo.slug)
];

export const catalogServiceSelect = {
  slug: true,
  priceExact: true,
  priceFrom: true,
  durationMinutes: true,
  coursePrice4: true,
  coursePrice6: true,
  coursePrice10: true,
  isActive: true,
  deletedAt: true
} as const;

/** Прайс из базы: один запрос на рендер страницы (React `cache`). */
export const loadPriceCatalog = cache(async (): Promise<PriceCatalog> => {
  const [rows, promo] = await Promise.all([
    prisma.service.findMany({
      where: { slug: { in: [...CATALOG_SLUGS] } },
      select: catalogServiceSelect
    }),
    prisma.sitePromo.findFirst({ orderBy: { updatedAt: "desc" } })
  ]);
  return buildPriceCatalog(rows, promo);
});

/** Акция идёт: включена в CRM и последний день ещё не прошёл (по времени Читы). */
export function promoRunning(
  promo: Pick<PromoTerms, "isActive" | "lastDay">,
  now: Date = new Date()
) {
  return promo.isActive && isPromoActive(now, promo.lastDay);
}

/** Диапазон цен брендовых услуг — для страниц направлений (без торговых названий). */
export function catalogBotulinumRange(catalog: PriceCatalog, kind: "wrinkles" | "hyperhidrosis") {
  const prices = catalog.botulinum
    .filter((item) => item.slug.startsWith(`${kind}-`))
    .map((item) => item.priceExact)
    .filter((price): price is number => price !== null);
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

import type { Prisma } from "@prisma/client/index";
import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { hasPermission, type AuthUser } from "@/domain/auth/rbac";
import { CURRENT_PROMO } from "@/domain/promo/current-promo";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { formatRub } from "@/domain/finance/money";
import { COSMETOLOGY_PRICE_GROUPS, LASER_SERVICES } from "./current-price-list";
import { comboRegularPrice, LASER_COMBOS } from "./laser-combo";
import { CATALOG_SLUGS } from "./price-catalog";
import { cosmetologyDescription, laserDescription } from "./publish-current-price-list";

const rubles = z.number().int().min(0).max(10_000_000);

/** Правка цены услуги из прайса в CRM («Цены»). */
export const servicePriceSchema = z.object({
  priceExact: rubles.nullable(),
  priceFrom: rubles.nullable().default(null),
  durationMinutes: z.number().int().min(5, "Не меньше 5 минут").max(480, "Не больше 8 часов"),
  coursePrice4: rubles.nullable().default(null),
  coursePrice6: rubles.nullable().default(null),
  coursePrice10: rubles.nullable().default(null),
  isActive: z.boolean()
});

export type ServicePriceInput = z.infer<typeof servicePriceSchema>;

/** Условия акции на сайте. Код акции — часть рекламных ссылок, он не меняется. */
export const promoTermsSchema = z.object({
  name: z.string().trim().min(2, "Название акции").max(80),
  lastDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Последний день акции"),
  firstSessionDiscountPercent: z.number().int().min(0).max(90),
  referralDiscountPercent: z.number().int().min(0).max(90),
  isActive: z.boolean()
});

export type PromoTermsInput = z.infer<typeof promoTermsSchema>;

type ServiceKind = "laser" | "combo" | "cosmetology";

const laserBySlug = new Map(LASER_SERVICES.map((zone) => [zone.slug, zone]));
const comboBySlug = new Map(LASER_COMBOS.map((combo) => [combo.slug, combo]));
const cosmetologyBySlug = new Map(
  COSMETOLOGY_PRICE_GROUPS.flatMap((group) =>
    group.items.map((item) => [item.slug, { item, group }] as const)
  )
);

export function serviceKind(slug: string): ServiceKind | null {
  if (laserBySlug.has(slug)) return "laser";
  if (comboBySlug.has(slug)) return "combo";
  if (cosmetologyBySlug.has(slug)) return "cosmetology";
  return null;
}

/** Проверки, которые зависят от вида услуги. Возвращает данные для записи в базу. */
export function priceUpdateData(
  kind: ServiceKind,
  input: ServicePriceInput
): Omit<ServicePriceInput, never> {
  if (kind === "laser") {
    if (!input.priceExact) throw new ValidationError("Укажите цену сеанса");
    if (!input.coursePrice4 || !input.coursePrice6 || !input.coursePrice10) {
      throw new ValidationError("Укажите цены курсов на 4, 6 и 10 сеансов");
    }
    return { ...input, priceFrom: null };
  }
  if (kind === "combo") {
    if (!input.priceExact) throw new ValidationError("Укажите цену комплекса");
    return {
      ...input,
      priceFrom: null,
      coursePrice4: null,
      coursePrice6: null,
      coursePrice10: null
    };
  }
  return { ...input, coursePrice4: null, coursePrice6: null, coursePrice10: null };
}

function changeSummary(
  before: Pick<Prisma.ServiceGetPayload<object>, keyof ServicePriceInput>,
  after: ServicePriceInput
): string {
  const labels: Record<keyof ServicePriceInput, string> = {
    priceExact: "цена",
    priceFrom: "цена от",
    durationMinutes: "минут",
    coursePrice4: "курс 4",
    coursePrice6: "курс 6",
    coursePrice10: "курс 10",
    isActive: "на сайте"
  };
  const show = (key: keyof ServicePriceInput, value: unknown) =>
    value === null || value === undefined
      ? "—"
      : typeof value === "boolean"
        ? value
          ? "да"
          : "нет"
        : key === "durationMinutes"
          ? String(value)
          : formatRub(Number(value));
  const parts = (Object.keys(labels) as (keyof ServicePriceInput)[])
    .filter((key) => before[key] !== after[key])
    .map((key) => `${labels[key]}: ${show(key, before[key])} → ${show(key, after[key])}`);
  return parts.length ? parts.join("; ") : "без изменений";
}

export async function updateServicePrice(id: string, input: ServicePriceInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const service = await tx.service.findUnique({ where: { id }, include: { category: true } });
    if (!service || !CATALOG_SLUGS.includes(service.slug)) {
      throw new NotFoundError("Услуга не найдена в прайсе");
    }
    const kind = serviceKind(service.slug)!;
    const data = priceUpdateData(kind, input);

    let descriptions: { shortDescription: string; fullDescription: string } | null = null;
    if (kind === "laser") {
      const zone = laserBySlug.get(service.slug)!;
      const description = laserDescription({
        prices: {
          one: data.priceExact!,
          four: data.coursePrice4!,
          six: data.coursePrice6!,
          ten: data.coursePrice10!
        }
      });
      descriptions = {
        shortDescription: description,
        fullDescription: `Лазерная эпиляция зоны «${zone.zone}». ${description} Добривание при необходимости оплачивается отдельно.`
      };
    } else if (kind === "combo") {
      // Комплекс должен стоить меньше суммы своих зон — иначе он не нужен.
      const combo = comboBySlug.get(service.slug)!;
      const zones = await tx.service.findMany({
        where: { slug: { in: [...combo.zoneSlugs] } },
        select: { slug: true, priceExact: true }
      });
      const regular = comboRegularPrice(
        combo,
        zones.map((zone) => ({ slug: zone.slug, prices: { one: zone.priceExact ?? 0 } }))
      );
      if (data.priceExact! >= regular) {
        throw new ValidationError(
          `Комплекс должен стоить меньше суммы зон по отдельности (${formatRub(regular)})`
        );
      }
    } else {
      const { group } = cosmetologyBySlug.get(service.slug)!;
      const description = cosmetologyDescription(data, group.name);
      descriptions = {
        shortDescription: description,
        fullDescription: `${group.description}. ${description}`
      };
    }

    const updated = await tx.service.update({
      where: { id },
      data: { ...data, ...(descriptions ?? {}) }
    });
    await writeAudit({
      tx,
      userId,
      action: "price.update",
      entityType: "Service",
      entityId: id,
      description: `${service.name}: ${changeSummary(service, data)}`
    });
    return updated;
  });
}

/** Текущая акция: последняя изменённая, по умолчанию — из кода. */
export async function updateSitePromo(input: PromoTermsInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.sitePromo.findFirst({ orderBy: { updatedAt: "desc" } });
    const promo = current
      ? await tx.sitePromo.update({ where: { id: current.id }, data: input })
      : await tx.sitePromo.create({ data: { ...input, code: CURRENT_PROMO.code } });
    await writeAudit({
      tx,
      userId,
      action: "promo.update",
      entityType: "SitePromo",
      entityId: promo.id,
      description: `Акция «${promo.name}»: до ${promo.lastDay}, первый сеанс −${promo.firstSessionDiscountPercent}%, «Приведи подругу» −${promo.referralDiscountPercent}%, ${promo.isActive ? "включена" : "выключена"}`
    });
    return promo;
  });
}

/**
 * Цену, длительность и показ на сайте меняет только владелец («Цены»). В общем редакторе
 * услуг без права `prices.write` эти поля можно отправить, но не изменить.
 */
export function assertPriceFieldsUnchanged(
  user: AuthUser | null,
  before: {
    priceExact: number | null;
    priceFrom: number | null;
    durationMinutes: number;
    isActive: boolean;
  },
  input: {
    priceExact?: number | null;
    priceFrom?: number | null;
    durationMinutes?: number;
    isActive?: boolean;
  }
) {
  if (hasPermission(user, permissions.pricesWrite)) return;
  const changed = (["priceExact", "priceFrom", "durationMinutes", "isActive"] as const).some(
    (key) => input[key] !== undefined && input[key] !== before[key]
  );
  if (changed) {
    throw new ForbiddenError(
      "Цену, длительность и показ на сайте меняет владелец в разделе «Цены»"
    );
  }
}

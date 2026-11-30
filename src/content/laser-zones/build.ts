import { contraindications as laserContraindications } from "@/app/lazernaya-epilyatsiya/content";
import { NINA_PERFORMER } from "@/content/directions/performers";
import type { DirectionContent, DirectionTextSection } from "@/content/directions/types";
import { LASER_SHAVING_PRICE, type LaserPrices } from "@/domain/service/current-price-list";
import type { LASER_SERVICES } from "@/domain/service/current-price-list";
import type { LaserZone, PriceCatalog } from "@/domain/service/price-catalog";
import type { DirectionOffer } from "@/lib/direction-structured-data";
import { formatPrice } from "@/lib/utils";

// Страницы лазерной эпиляции по зонам. Медицинские формулировки опираются на тексты
// основной страницы /lazernaya-epilyatsiya, согласованные врачом; новые детали по зонам
// стоит показать врачу перед выкаткой.

const LASER_EQUIPMENT_IMAGE = { src: "/clinic/laser-equipment.webp", alt: "Аппарат для лазерной эпиляции в клинике «Сияние»" };

export const LASER_PARENT = { name: "Лазерная эпиляция", path: "/lazernaya-epilyatsiya" } as const;

type LaserZoneSlug = (typeof LASER_SERVICES)[number]["slug"];

export type LaserZonePageInput = {
  /** Последняя часть адреса: /lazernaya-epilyatsiya/<slug>. */
  slug: string;
  title: string;
  shortName: string;
  metaDescription: string;
  lead: string;
  zones: readonly LaserZoneSlug[];
  /** Подписи зон в таблице, если нужно отличие от прайса («Глубокое» → «Глубокое бикини»). */
  zoneLabels?: Partial<Record<LaserZoneSlug, string>>;
  image?: DirectionContent["image"];
  sections: DirectionContent["sections"];
  questions: DirectionContent["questions"];
  pricesNote?: string;
};

/** Описание страницы зоны: тексты из кода, цены подставляются из прайса при каждом показе. */
export type LaserZoneSpec = LaserZonePageInput & { path: string };

export type LaserZonePage = { content: DirectionContent; offers: DirectionOffer[]; zones: readonly LaserZoneSlug[] };

const rub = (value: number) => formatPrice(null, value);

export function zoneBookingHref(zone: string) {
  return `/booking?booking=laser&service=${zone}`;
}

export function defineLaserZonePage(input: LaserZonePageInput): LaserZoneSpec {
  return { ...input, path: `${LASER_PARENT.path}/${input.slug}` };
}

/**
 * Метки цен в текстах страниц: «{price:laser-underarms:six}» — курс из 6 сеансов,
 * «{price:laser-shoulders+laser-forearms:one}» — сумма разовых сеансов нескольких зон.
 */
export function resolvePriceTokens(text: string, zones: readonly LaserZone[]): string {
  return text.replace(/\{price:([a-z0-9+-]+):(one|four|six|ten)\}/g, (_match, slugs: string, key: keyof LaserPrices) =>
    rub(
      slugs.split("+").reduce((sum, slug) => {
        const zone = zones.find((item) => item.slug === slug);
        if (!zone) throw new Error(`Нет зоны ${slug} в прайсе`);
        return sum + zone.prices[key];
      }, 0)
    )
  );
}

type SectionEntry = DirectionContent["sections"][number];

function isSectionPair(
  section: SectionEntry
): section is readonly [DirectionTextSection, DirectionTextSection] {
  return Array.isArray(section);
}

function resolveSection(section: DirectionTextSection, zones: readonly LaserZone[]): DirectionTextSection {
  const resolve = (text: string) => resolvePriceTokens(text, zones);
  return {
    ...section,
    ...(section.paragraphs ? { paragraphs: section.paragraphs.map(resolve) } : {}),
    ...(section.items ? { items: section.items.map(resolve) } : {}),
    ...(section.note ? { note: resolve(section.note) } : {})
  };
}

export function buildLaserZonePage(
  input: LaserZoneSpec,
  catalog: Pick<PriceCatalog, "laserServices">
): LaserZonePage {
  const zones = input.zones.map((slug) => {
    const zone = catalog.laserServices.find((item) => item.slug === slug);
    if (!zone) throw new Error(`Нет зоны ${slug} в прайсе`);
    return zone;
  });
  const minPrice = Math.min(...zones.map((zone) => zone.prices.one));
  const path = input.path;

  const content: DirectionContent = {
    path,
    title: input.title,
    seoTitle: `${input.title} — цены и курсы`,
    shortName: input.shortName,
    serviceType: "Лазерная эпиляция",
    metaDescription: input.metaDescription,
    lead: input.lead,
    priceBadge: `от ${rub(minPrice)} за сеанс`,
    facts: [
      { value: `от ${Math.min(...zones.map((zone) => zone.durationMinutes))} мин`, label: "длится сеанс" },
      { value: "до 16%", label: "выгоднее курсом, чем разовыми сеансами" },
      { value: "Диодный", label: "лазер с охлаждением насадки" }
    ],
    image: input.image ?? LASER_EQUIPMENT_IMAGE,
    shareImage: LASER_EQUIPMENT_IMAGE,
    bookingHref: zoneBookingHref(zones[0].slug),
    bookingLabel: "Записаться",
    parent: LASER_PARENT,
    prices: {
      title: "Цены",
      head: ["Зона", "1 сеанс", "4 сеанса", "6 сеансов", "10 сеансов"],
      rows: zones.map((zone) => ({
        name: `${input.zoneLabels?.[zone.slug] ?? zone.zone} · ${zone.durationMinutes} мин`,
        cells: [rub(zone.prices.one), rub(zone.prices.four), rub(zone.prices.six), rub(zone.prices.ten)],
        href: zoneBookingHref(zone.slug)
      })),
      note:
        input.pricesNote ??
        `Курс выгоднее разовых сеансов — экономия до 16%. Если зона не подготовлена, специалист добреет её перед процедурой — ${rub(LASER_SHAVING_PRICE)}. Нажмите на зону, чтобы записаться.`
    },
    performer: NINA_PERFORMER,
    sections: input.sections.map((section) =>
      isSectionPair(section)
        ? ([
            resolveSection(section[0], catalog.laserServices),
            resolveSection(section[1], catalog.laserServices)
          ] as const)
        : resolveSection(section, catalog.laserServices)
    ),
    contraindications: laserContraindications,
    questions: input.questions.map((item) => ({
      question: item.question,
      answer: resolvePriceTokens(item.answer, catalog.laserServices)
    }))
  };

  const offers: DirectionOffer[] = zones.map((zone) => ({
    name: `Лазерная эпиляция — ${(input.zoneLabels?.[zone.slug] ?? zone.zone).toLowerCase()} (1 сеанс)`,
    price: zone.prices.one,
    url: zoneBookingHref(zone.slug)
  }));

  return { content, offers, zones: input.zones };
}

/** Общие разделы, которые повторяются на страницах зон с небольшими отличиями. */
export function preparationSection(extra: readonly string[] = []): DirectionTextSection {
  return {
    title: "Подготовка",
    items: [
      "Побрейте зону за 1–2 дня до сеанса. Волосы должны быть короткими, но видимыми — около 1 мм.",
      "За 4 недели до сеанса не удаляйте волосы с корнем: воском, шугарингом, пинцетом или эпилятором.",
      "За 2 недели до сеанса не загорайте на солнце и в солярии, не используйте автозагар.",
      "В день процедуры не наносите на зону крем, дезодорант и косметику.",
      ...extra
    ]
  };
}

export function aftercareSection(extra: readonly string[] = []): DirectionTextSection {
  return {
    title: "После сеанса",
    items: [
      "Лёгкое покраснение и ощущение тепла — нормальная реакция, обычно проходит за несколько часов.",
      "2–3 дня не посещайте баню, сауну и бассейн, избегайте интенсивных тренировок.",
      "2 недели не загорайте; на открытые зоны наносите крем с SPF 50.",
      "Между сеансами волосы можно только брить — не выщипывайте их и не используйте воск.",
      ...extra
    ]
  };
}

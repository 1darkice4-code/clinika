import { comboRegularPrice } from "@/domain/service/laser-combo";

/**
 * Условия акции по умолчанию — для новой установки. На проде условия хранятся в базе
 * (`SitePromo`) и правятся владельцем в CRM; сайт берёт их из `loadPriceCatalog().promo`.
 * После `lastDay` баннеры скрываются сами, а страница /akcii сообщает, что акция завершилась.
 */
export const CURRENT_PROMO = {
  code: "gladkiy-sezon",
  name: "Сезон гладкой кожи",
  /** Последний день акции включительно, по времени Читы. */
  lastDay: "2027-02-28",
  firstSessionDiscountPercent: 30,
  referralDiscountPercent: 15
} as const;

/** Чита — UTC+9 круглый год. */
const CHITA_OFFSET = "+09:00";

export function isPromoActive(now: Date = new Date(), lastDay: string = CURRENT_PROMO.lastDay) {
  return now.getTime() <= new Date(`${lastDay}T23:59:59${CHITA_OFFSET}`).getTime();
}

export type SitePromoTerms = {
  code: string;
  lastDay: string;
  firstSessionDiscountPercent: number;
  /** Выключенная в CRM акция скидок не даёт. */
  isActive?: boolean;
};

/**
 * Скидка «первый сеанс» для записи с сайта по ссылке акции (utm_campaign = код акции).
 * Действует, пока идёт акция, на зону лазера (у комплексов своя цена) и только для
 * клиента, который ещё не был на лазерной эпиляции в клинике. Возвращает рубли.
 */
export function sitePromoDiscount(input: {
  campaign: string | null | undefined;
  price: number | null;
  isLaserZone: boolean;
  hadLaserVisit: boolean;
  now?: Date;
  promo?: SitePromoTerms;
}): number {
  const promo = input.promo ?? CURRENT_PROMO;
  if ("isActive" in promo && promo.isActive === false) return 0;
  if (!input.campaign || input.campaign !== promo.code) return 0;
  if (!isPromoActive(input.now ?? new Date(), promo.lastDay)) return 0;
  if (!input.isLaserZone || input.hadLaserVisit || !input.price || input.price <= 0) return 0;
  return Math.round((input.price * promo.firstSessionDiscountPercent) / 100);
}

export function promoLastDayLabel(lastDay: string = CURRENT_PROMO.lastDay) {
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "Asia/Chita" }).format(
    new Date(`${lastDay}T12:00:00${CHITA_OFFSET}`)
  );
}

export function promoBookingHref({
  service,
  booking = "laser",
  code = CURRENT_PROMO.code
}: { service?: string; booking?: "laser" | "doctor"; code?: string } = {}) {
  const params = new URLSearchParams({ booking, promo: code });
  if (service) params.set("service", service);
  return `/booking?${params}`;
}

/** «около 1 ч 30 мин» — длительность визита для текстов акции. */
export function durationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} мин`;
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`;
}

export type PromoOffer = {
  id: "first-session" | "bikini-underarms" | "full-body" | "referral";
  title: string;
  price?: { now: number; was: number };
  badge: string;
  text: string;
  cta?: { label: string; href: string };
  /** Текст, который подставляется в комментарий к записи. */
  bookingNote: string;
};

/** Что нужно для предложений акции — подходит `PriceCatalog`. */
export type PromoOffersSource = {
  promo: { code: string; firstSessionDiscountPercent: number; referralDiscountPercent: number };
  combo: { slug: string; zoneSlugs: readonly string[]; price: number };
  fullBodyCombo: { slug: string; zoneSlugs: readonly string[]; price: number; durationMinutes: number };
  laserServices: readonly { slug: string; prices: { one: number } }[];
};

export function promoOffers(source: PromoOffersSource): PromoOffer[] {
  const { code, firstSessionDiscountPercent: first, referralDiscountPercent: referral } = source.promo;
  const { combo, fullBodyCombo, laserServices } = source;
  return [
    {
      id: "first-session",
      title: "Первый сеанс любой зоны",
      badge: `−${first}%`,
      text: `Для тех, кто впервые делает лазерную эпиляцию в «Сиянии». Скидка ${first}% на первый сеанс любой зоны из прайса.`,
      cta: { label: "Выбрать зону", href: promoBookingHref({ code }) },
      bookingNote: `первый сеанс −${first}%`
    },
    {
      id: "bikini-underarms",
      title: "Глубокое бикини + подмышки",
      price: { now: combo.price, was: comboRegularPrice(combo, laserServices) },
      badge: "комплекс",
      text: "Две самые популярные зоны за один визит — дешевле, чем по отдельности.",
      cta: { label: "Записаться", href: promoBookingHref({ service: combo.slug, code }) },
      bookingNote: "комплекс «Глубокое бикини + подмышки»"
    },
    {
      id: "full-body",
      title: "Всё тело",
      price: { now: fullBodyCombo.price, was: comboRegularPrice(fullBodyCombo, laserServices) },
      badge: "комплекс",
      text: `Ноги полностью, глубокое бикини и подмышки за один визит, около ${durationLabel(fullBodyCombo.durationMinutes)}.`,
      cta: { label: "Записаться", href: promoBookingHref({ service: fullBodyCombo.slug, code }) },
      bookingNote: "комплекс «Всё тело»"
    },
    {
      id: "referral",
      title: "Приведи подругу",
      badge: `−${referral}% обеим`,
      text: `Подруга приходит на первый сеанс и называет ваше имя — вы обе получаете скидку ${referral}% на следующий сеанс.`,
      bookingNote: "по приглашению подруги"
    }
  ];
}

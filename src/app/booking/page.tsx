import type { Metadata } from "next";
import { ArrowUpRight, Clock, MapPin, Phone } from "lucide-react";
import { BookingForm } from "@/components/booking/booking-form";
import { readCampaignQuery } from "@/domain/analytics/attribution";
import { getPublicBookingCatalog, getPublicContacts } from "@/domain/booking/public-catalog";
import { formatWorkingHours } from "@/lib/clinic-structured-data";
import { buildDirectionsUrl } from "@/lib/map";
import { promoOffers } from "@/domain/promo/current-promo";
import { loadPriceCatalog, promoRunning } from "@/domain/service/price-catalog";
import { LASER_COMBO, LASER_COMBO_SLUGS } from "@/domain/service/laser-combo";
import { prisma } from "@/lib/prisma";
import { ClinicPage } from "../clinic-page";
import styles from "../clinic-pages.module.css";
import home from "../home.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Записаться на приём в клинику в Чите",
  description: "Онлайн-запись в клинику «Сияние» в Чите. Выберите услугу и свободное время.",
  alternates: { canonical: "/booking" }
};

export default async function BookingPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ services, specialists, bookingDate, contacts }, query, marketingConsent, publicContacts, catalog] =
    await Promise.all([
      getPublicBookingCatalog(),
      searchParams,
      prisma.legalDocument.findFirst({
        where: { type: "MARKETING_CONSENT", status: "PUBLISHED" },
        orderBy: { publishedAt: "desc" },
        select: { slug: true, version: true }
      }),
      getPublicContacts(),
      loadPriceCatalog()
    ]);
  const workingHours = formatWorkingHours(publicContacts.workingHours);
  const initialService = services.find((service) => service.slug === query.service);
  const initialDirection =
    initialService?.requiresResourceId || query.booking === "laser" ? "laser" : "doctor";
  const initialMode = query.request === "callback" ? "lead" : "appointment";
  const { attribution } = readCampaignQuery(query);
  const isLaserCombo = Boolean(initialService && LASER_COMBO_SLUGS.has(initialService.slug));
  // Запись по ссылке акции: помечаем комментарий и кампанию, чтобы администратор увидел акцию.
  const promoApplied = query.promo === catalog.promo.code && promoRunning(catalog.promo);
  const promoOffer = promoApplied
    ? (promoOffers(catalog).find((offer) => offer.cta?.href.includes(`service=${initialService?.slug ?? "-"}`)) ??
      promoOffers(catalog)[0])
    : null;
  const promoComment = promoOffer ? `Акция «${catalog.promo.name}»: ${promoOffer.bookingNote}.` : undefined;

  return (
    <ClinicPage phone={contacts.phone} address={contacts.address} email={contacts.email}>
      <main id="clinic-main" tabIndex={-1} className={`${styles.stage} ${styles.booking}`}>
        <div className={`${home.shell} ${styles.stageInner}`}>
          <div className={styles.intro}>
            <h1 className={`${home.title} ${styles.pageTitle}`}>Записаться на приём</h1>
            <p className={styles.description}>
              Выберите услугу и время. Администратор подтвердит запись.
            </p>
            <a href={`tel:${contacts.phone}`} className={home.heroLink}>
              <Phone size={16} aria-hidden="true" /> {contacts.phone}
            </a>
            {promoComment && (
              <p className={styles.promoNote} role="status">
                {promoComment}{" "}
                {promoOffer?.price
                  ? "Цена комплекса уже указана в записи."
                  : promoOffer?.id === "first-session"
                    ? "Если вы ещё не делали у нас лазерную эпиляцию, скидка на первый сеанс сразу учтётся в записи."
                    : "Скидку администратор учтёт при подтверждении записи."}
              </p>
            )}
          </div>
          <div className={`light ${styles.bookingPanel}`}>
            <BookingForm
              key={`${initialMode}:${initialDirection}:${initialService?.id ?? ""}:${promoComment ?? ""}`}
              initialComment={promoComment}
              bookingDate={bookingDate}
              initialMode={initialMode}
              initialDirection={initialDirection}
              initialServiceId={initialService?.id}
              startWithTime={isLaserCombo}
              attribution={{
                ...attribution,
                ...(promoApplied && !attribution.utmCampaign ? { utmCampaign: catalog.promo.code } : {}),
                landingPage: initialService?.slug === LASER_COMBO.slug ? `/services/${LASER_COMBO.slug}` : undefined
              }}
              marketingConsent={marketingConsent}
              services={services}
              specialists={specialists}
            />
          </div>

          {/* Что будет после записи и как добраться — чтобы под формой не было пустого поля. */}
          <section className={styles.bookingInfo} aria-labelledby="booking-steps-title">
            <h2 id="booking-steps-title" className="sr-only">Как проходит запись</h2>
            <ol className={styles.bookingSteps}>
              <li>
                <span aria-hidden="true">1</span>
                <div>
                  <strong>Выберите услугу и время</strong>
                  <p>Онлайн, за пару минут.</p>
                </div>
              </li>
              <li>
                <span aria-hidden="true">2</span>
                <div>
                  <strong>Администратор подтвердит запись</strong>
                  <p>Свяжется с вами и уточнит время.</p>
                </div>
              </li>
              <li>
                <span aria-hidden="true">3</span>
                <div>
                  <strong>Приходите в клинику</strong>
                  <p>Перед процедурой специалист осмотрит кожу и проверит противопоказания.</p>
                </div>
              </li>
            </ol>
            <div className={styles.bookingContacts}>
              <a href={buildDirectionsUrl(contacts.address)} target="_blank" rel="noreferrer">
                <MapPin size={17} aria-hidden="true" />
                <span>
                  {contacts.address}
                  <small>
                    Построить маршрут <ArrowUpRight size={13} aria-hidden="true" />
                  </small>
                </span>
              </a>
              {workingHours.length > 0 && (
                <p>
                  <Clock size={17} aria-hidden="true" />
                  <span className={styles.hoursLines}>
                    {workingHours.map((line) => (
                      <span key={line}>{line}</span>
                    ))}
                  </span>
                </p>
              )}
              <a href={`tel:${contacts.phone}`}>
                <Phone size={17} aria-hidden="true" />
                <span>{contacts.phone}</span>
              </a>
            </div>
          </section>
        </div>
      </main>
    </ClinicPage>
  );
}

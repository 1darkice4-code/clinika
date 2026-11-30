import type { Metadata } from "next";
import { ArrowDown, ArrowRight } from "lucide-react";
import Link from "next/link";
import { LaserPriceList } from "@/components/pricing/laser-price-list";
import { JsonLd } from "@/components/seo/json-ld";
import { CLINIC_SITE_URL } from "@/config/clinic";
import { getPublicContacts, getPublicLaserPricing } from "@/domain/booking/public-catalog";
import { breadcrumbNode, clinicNode, CLINIC_ID, jsonLdGraph, webPageNode, websiteNode } from "@/lib/clinic-structured-data";
import { MEDICAL_WARNING } from "@/components/direction/direction-landing";
import { loadPriceCatalog } from "@/domain/service/price-catalog";
import { formatPrice } from "@/lib/utils";
import { ClinicPage } from "../clinic-page";
import styles from "../clinic-pages.module.css";
import home from "../home.module.css";
import price from "./prices.module.css";

export const metadata: Metadata = {
  title: "Цены на косметологию и лазерную эпиляцию в Чите",
  description:
    "Прайс клиники «Сияние» в Чите: консультации косметолога, процедуры и лазерная эпиляция по зонам. Цены за один сеанс и курсы.",
  alternates: { canonical: "/prices" },
  openGraph: {
    type: "website",
    locale: "ru_RU",
    siteName: "Сияние",
    url: "/prices",
    title: "Цены на косметологию и лазерную эпиляцию в Чите",
    description:
      "Прайс клиники «Сияние» в Чите: консультации косметолога, процедуры и лазерная эпиляция по зонам. Цены за один сеанс и курсы.",
    images: [{ url: "/clinic/treatment-room.webp", alt: "Кабинет клиники «Сияние»" }]
  }
};

export const dynamic = "force-dynamic";

const GROUP_LINKS: Record<string, { href: string; label: string }[]> = {
  "botulinum-therapy": [
    { href: "/botulinoterapiya", label: "О ботулинотерапии" },
    { href: "/lechenie-gipergidroza", label: "О лечении гипергидроза" }
  ],
  "contour-plastic": [
    { href: "/konturnaya-plastika", label: "О контурной пластике" },
    { href: "/konturnaya-plastika/guby", label: "Увеличение губ" }
  ],
  "cosmetology-consultations": [{ href: "/dermatolog-kosmetolog", label: "О приёме дерматолога-косметолога" }]
};

export default async function PricesPage() {
  const [{ contacts: { phone, address, email }, bookableZones }, schemaContacts, catalog] = await Promise.all([
    getPublicLaserPricing(),
    getPublicContacts(),
    loadPriceCatalog()
  ]);
  const cosmetologyGroups = catalog.publicCosmetologyGroups;
  const offer = (name: string, price: number) => ({
    "@type": "Offer",
    price,
    priceCurrency: "RUB",
    seller: { "@id": CLINIC_ID },
    itemOffered: { "@type": "Service", name, provider: { "@id": CLINIC_ID } }
  });
  const structuredData = jsonLdGraph([
    clinicNode(schemaContacts),
    websiteNode(),
    webPageNode({
      path: "/prices",
      name: String(metadata.title),
      description: String(metadata.description),
      about: `${CLINIC_SITE_URL}/prices#catalog`
    }),
    {
      "@type": "OfferCatalog",
      "@id": `${CLINIC_SITE_URL}/prices#catalog`,
      name: "Услуги и цены клиники «Сияние»",
      itemListElement: [
        {
          "@type": "OfferCatalog",
          name: "Лазерная эпиляция",
          itemListElement: catalog.laserServices.filter((zone) => zone.visible).map((zone) => offer(`Лазерная эпиляция — ${zone.group.toLowerCase()}, ${zone.zone.toLowerCase()}`, zone.prices.one))
        },
        ...cosmetologyGroups.map((group) => ({
          "@type": "OfferCatalog",
          name: group.name,
          itemListElement: group.items.flatMap((item) => {
            const price = item.priceExact ?? item.priceFrom ?? null;
            return price && price > 0 ? [offer(item.name, price)] : [];
          })
        }))
      ]
    },
    breadcrumbNode("/prices", [{ name: "Цены", path: "/prices" }])
  ]);

  return (
    <ClinicPage phone={phone} address={address} email={email}>
      <JsonLd data={structuredData} />
      <main id="clinic-main" tabIndex={-1}>
        <div className={price.stage}>
          <div className={home.shell}>
            <div id="price-sections" className={price.intro}>
              <div>
                <h1>Услуги и цены</h1>
                <p>{address}</p>
              </div>
              <nav className={price.jumps} aria-label="Разделы прайса">
                <a href="#laser-hair-removal">Лазерная эпиляция</a>
                <a href="#cosmetology-prices">
                  Косметология <ArrowDown size={16} aria-hidden="true" />
                </a>
              </nav>
            </div>

            <section id="laser-hair-removal" className={price.section} aria-labelledby="laser-price-title">
              <h2 id="laser-price-title" className="sr-only">Лазерная эпиляция</h2>
              <div className={styles.laserPricePanel}>
                <LaserPriceList bookableZones={bookableZones} />
              </div>
              <div className={price.notes}>
                <p>Добривание зоны при необходимости — {formatPrice(null, catalog.shavingPrice)}.</p>
                <Link href="/lazernaya-epilyatsiya">
                  О лазерной эпиляции в клинике <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </section>
          </div>
        </div>

        <div className={`${home.shell} ${styles.priceContent}`}>
          <section id="cosmetology-prices" className={price.section} aria-labelledby="cosmetology-price-title">
            <h2 id="cosmetology-price-title" className={price.title}>Косметология</h2>
            <div className={styles.disclosureList}>
              {cosmetologyGroups.map((group, index) => (
                <details key={group.slug} id={group.slug} open={index === 0}>
                  <summary>{group.name}</summary>
                  <p>{group.description}</p>
                  <table className={styles.priceTable} aria-label={group.name}>
                    <thead>
                      <tr>
                        <th scope="col">Услуга</th>
                        <th scope="col">Цена</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((item) => (
                        <tr key={item.slug}>
                          <th scope="row">{item.name}</th>
                          <td>{formatPrice(item.priceFrom ?? null, item.priceExact)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {GROUP_LINKS[group.slug] && (
                    <p className={price.groupLinks}>
                      {GROUP_LINKS[group.slug].map((link) => (
                        <Link key={link.href} href={link.href}>
                          {link.label} <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      ))}
                    </p>
                  )}
                </details>
              ))}
            </div>
            <p className={styles.priceNotice}>
              Цены могут отличаться. Уточнить стоимость и записаться можно по телефону{" "}
              <a href={`tel:${phone}`}>{phone}</a>. Препарат и дозировку для ботулинотерапии врач подбирает
              на очном приёме.
            </p>
            <p className={price.medicalWarning} role="note">{MEDICAL_WARNING}</p>
          </section>
        </div>
      </main>
    </ClinicPage>
  );
}

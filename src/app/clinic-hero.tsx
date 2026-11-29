import { ArrowRight, MapPin } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CompassStar } from "@/components/direction/masthead-figure";
import styles from "./home.module.css";

const brand = "Сияние";

/** Модель в шапке главной: прозрачный фон, нижний край — срез по кромке шапки. */
const HERO_MODEL = {
  src: "/clinic/model-home-smile.webp",
  alt: "Клиника эстетической медицины «Сияние»: улыбающаяся модель",
  width: 1225,
  height: 1795
};

export type HeroPromo = { label: string; href: string };
export type HeroQuickLink = { label: string; price: string; href: string };

export function ClinicHero({
  address,
  promo,
  laserBookingHref = "/booking?booking=laser",
  quickLinks = []
}: {
  address: string;
  /** Строка действующей акции; без неё блок не выводится. */
  promo?: HeroPromo | null;
  laserBookingHref?: string;
  /** Популярные услуги с ценами — карточка справа на широком экране. */
  quickLinks?: HeroQuickLink[];
}) {
  return (
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={styles.heroShade} aria-hidden="true" />
      <div className={styles.heroLight} aria-hidden="true" />
      <div className={styles.heroContent}>
        <div
          className={styles.heroModel}
          style={
            {
              "--ring-x": "58.6%",
              "--ring-y": "39.0%",
              "--ring-y-m": "57.1%",
              "--ring-d": "94.7%",
              "--hero-ratio": 0.6825
            } as CSSProperties
          }
        >
          <span className={styles.heroModelGlow} aria-hidden="true" />
          <span className={styles.heroModelRing} aria-hidden="true" />
          <CompassStar className={`${styles.heroModelStar} ${styles.heroModelStarLarge}`} />
          <CompassStar className={`${styles.heroModelStar} ${styles.heroModelStarSmall}`} />
          <Image
            src={HERO_MODEL.src}
            alt={HERO_MODEL.alt}
            width={HERO_MODEL.width}
            height={HERO_MODEL.height}
            sizes="(max-width: 1023px) 92vw, 38vw"
            preload
            className={styles.heroModelImage}
          />
        </div>
        <div className={styles.heroCopy}>
          <h1 id="home-title" className={styles.heroHeading} aria-label={`Клиника эстетической медицины «${brand}»`}>
            <span className={styles.eyebrow}>
              <span className={styles.brandSpark} aria-hidden="true" /> Клиника эстетической медицины
            </span>{" "}
            <span className={styles.heroTitle}>
              <span className={styles.heroWord} aria-hidden="true">
                {Array.from(brand, (letter, index) => (
                  <span key={index}>{letter}</span>
                ))}
              </span>
            </span>
          </h1>
          <p className={styles.heroDescription}>
            Лазерная эпиляция, ботулинотерапия и контурная пластика в Чите. Приём врача-дерматолога.
          </p>
          {promo && (
            <Link href={promo.href} className={styles.heroPromo}>
              <span className={styles.heroPromoDot} aria-hidden="true" />
              {promo.label}
              <ArrowRight aria-hidden="true" size={15} />
            </Link>
          )}
          <div className={styles.heroActions}>
            <Link id="booking" href={laserBookingHref} className={styles.buttonBrass}>
              Записаться на лазер <ArrowRight aria-hidden="true" size={19} />
            </Link>
            <Link href="/booking?booking=doctor&service=cosmetologist-consultation" className={styles.heroLink}>
              Консультация врача <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </div>
        {quickLinks.length > 0 && (
          <aside className={styles.heroAside} aria-labelledby="hero-aside-title">
            <p id="hero-aside-title" className={styles.heroAsideTitle}>Популярное</p>
            <ul>
              {quickLinks.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>
                    <span>{item.label}</span>
                    <span className={styles.heroAsidePrice}>{item.price}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className={styles.heroAsideFooter}>
              <a href="#contacts">
                <MapPin aria-hidden="true" size={16} />
                {address}
              </a>
              <Link href="/prices">
                Все цены <ArrowRight aria-hidden="true" size={15} />
              </Link>
            </div>
          </aside>
        )}
        <div className={styles.heroAddress} data-testid="hero-facts">
          <p>
            <a href="#contacts">
              <MapPin aria-hidden="true" size={17} />
              {address}
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}

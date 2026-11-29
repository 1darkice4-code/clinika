import type { ReactNode } from "react";
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  Clock,
  Info,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Target,
  UserCheck,
  Zap
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { MastheadFigure } from "./masthead-figure";
import { shareImageOf } from "@/content/directions/metadata";
import { ClinicPage } from "@/app/clinic-page";
import styles from "@/app/clinic-pages.module.css";
import direction from "@/app/direction.module.css";
import home from "@/app/home.module.css";
import type { DirectionContent, DirectionFact, DirectionTextSection } from "@/content/directions/types";
import type { ClinicSchemaContacts } from "@/lib/clinic-structured-data";
import { buildDirectionStructuredData, serializeJsonLd, type DirectionOffer } from "@/lib/direction-structured-data";
import { buildDirectionsUrl } from "@/lib/map";

export const MEDICAL_WARNING = "Имеются противопоказания. Необходима консультация специалиста.";

const RELATED = [
  { path: "/lazernaya-epilyatsiya", name: "Лазерная эпиляция" },
  { path: "/botulinoterapiya", name: "Ботулинотерапия" },
  { path: "/lechenie-gipergidroza", name: "Лечение гипергидроза" },
  { path: "/konturnaya-plastika", name: "Контурная пластика" },
  { path: "/konturnaya-plastika/guby", name: "Увеличение губ" },
  { path: "/dermatolog-kosmetolog", name: "Дерматолог-косметолог" }
];

export type RelatedLink = { path: string; name: string };

export function RelatedDirections({
  currentPath,
  title = "Другие направления клиники",
  links = RELATED
}: {
  currentPath: string;
  title?: string;
  links?: readonly RelatedLink[];
}) {
  return (
    <nav className={direction.related} aria-label={title}>
      <p>{title}</p>
      <ul>
        {links.filter((item) => item.path !== currentPath).map((item) => (
          <li key={item.path}>
            <Link href={item.path} className={home.textLink}>
              {item.name} <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Иконка карточки по смыслу заголовка («Подготовка», «После процедуры» и т. п.). */
function SectionIcon({ title }: { title: string }) {
  const t = title.toLowerCase();
  const props = { size: 20, strokeWidth: 1.75 };
  if (t.includes("подготов")) return <ClipboardCheck {...props} />;
  if (t.startsWith("после")) return <ShieldCheck {...props} />;
  if (t.includes("как работает") || t.includes("как это работает")) return <Zap {...props} />;
  if (t.includes("зоны") || t.includes("можно исправить") || t.includes("с чем можно")) return <Target {...props} />;
  if (t.includes("кому")) return <UserCheck {...props} />;
  if (t.includes("держится") || t.includes("сколько")) return <Clock {...props} />;
  if (t.includes("когда")) return <CalendarDays {...props} />;
  if (t.includes("что такое")) return <Info {...props} />;
  return <Sparkles {...props} />;
}

export function TextSection({
  section,
  id,
  level = 2,
  card = false
}: {
  section: DirectionTextSection;
  id?: string;
  level?: 2 | 3;
  /** Раздел из пары колонок — карточка с иконкой и заголовком поменьше. */
  card?: boolean;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  const steps = section.variant === "steps" || (section.title.startsWith("Как проходит") && Boolean(section.items));
  const headingClass = card ? direction.cardTitle : level === 2 ? `${home.title} ${styles.sectionTitle}` : direction.subTitle;
  return (
    <div className={card ? direction.infoCard : undefined}>
      {card && (
        <span className={direction.cardIcon} aria-hidden="true">
          <SectionIcon title={section.title} />
        </span>
      )}
      <Heading id={id} className={headingClass}>
        {section.title}
      </Heading>
      {section.paragraphs?.map((paragraph) => (
        <p key={paragraph} className={direction.bodyText}>{paragraph}</p>
      ))}
      {section.items &&
        (steps ? (
          <ol className={direction.steps}>
            {section.items.map((item, index) => (
              <li key={item}>
                <span className={direction.stepNumber} aria-hidden="true">{index + 1}</span>
                <p>{item}</p>
              </li>
            ))}
          </ol>
        ) : (
          <ul className={direction.bulletList}>
            {section.items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        ))}
      {section.note && <p className={styles.priceNotice}>{section.note}</p>}
    </div>
  );
}

/** Крупные цифры-факты: «3–6 мес. — держится эффект». */
export function FactStrip({ facts }: { facts: readonly DirectionFact[] }) {
  return (
    <section aria-label="Коротко о процедуре" className={direction.facts}>
      <ul>
        {facts.map((fact) => (
          <li key={fact.label}>
            <strong>{fact.value}</strong>
            <span>{fact.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DirectionLanding({
  content,
  offers,
  contacts,
  afterPrices,
  beforeFaq,
  related
}: {
  content: DirectionContent;
  offers: DirectionOffer[];
  contacts: ClinicSchemaContacts;
  /** Блок сразу после цен — например, акция. */
  afterPrices?: ReactNode;
  /** Блок перед частыми вопросами — например, отзывы. */
  beforeFaq?: ReactNode;
  /** Дополнительные перекрёстные ссылки, например другие зоны лазерной эпиляции. */
  related?: { title: string; links: readonly RelatedLink[] };
}) {
  const { phone, address, email } = contacts;
  const structuredData = buildDirectionStructuredData({
    ...contacts,
    path: content.path,
    title: content.title,
    description: content.metaDescription,
    serviceType: content.serviceType,
    breadcrumb: content.shortName,
    parent: content.parent,
    image: shareImageOf(content).src,
    offers,
    questions: content.questions
  });
  const slug = content.path.slice(1).replace(/\//g, "-");
  const head = content.prices.head ?? ["Услуга", "Цена"];
  const longestWord = Math.max(...content.title.split(/\s+/).map((word) => word.length));
  const titleClass = `${home.title} ${direction.mastheadTitle} ${longestWord > 12 ? direction.mastheadTitleLong : ""}`;

  return (
    <ClinicPage phone={phone} address={address} email={email} bookingHref={content.bookingHref}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }} />
      <main id="clinic-main" tabIndex={-1}>
        <section className={direction.masthead} aria-labelledby={`${slug}-title`}>
          <div className={`${home.shell} ${direction.mastheadInner}`}>
            <div className={direction.mastheadCopy}>
              {content.parent && (
                <nav aria-label="Хлебные крошки" className={direction.breadcrumbs}>
                  <Link href="/">Главная</Link>
                  <span aria-hidden="true">/</span>
                  <Link href={content.parent.path}>{content.parent.name}</Link>
                </nav>
              )}
              <h1 id={`${slug}-title`} className={titleClass}>
                {content.title}
              </h1>
              <p>{content.lead}</p>
              <div className={styles.laserSummary}>
                <span>{content.priceBadge}</span>
                <a href={buildDirectionsUrl(address)}>
                  <MapPin size={16} aria-hidden="true" /> {address}
                </a>
              </div>
              <div className={styles.introActions}>
                <a href="#prices" className={home.buttonBrass}>
                  Смотреть цены <ArrowDown size={17} aria-hidden="true" />
                </a>
                <Link href={content.bookingHref} className={home.heroLink}>
                  {content.bookingLabel} <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>
            {content.image.cutout ? (
              <MastheadFigure
                src={content.image.src}
                alt={content.image.alt}
                width={content.image.width ?? 848}
                height={content.image.height ?? 736}
                ring={content.image.ring}
                chin={content.image.chin}
                scale={content.image.scale}
                centerOnDesktop={content.image.centerOnDesktop}
                unoptimized={content.image.unoptimized}
              />
            ) : (
              <div className={direction.mastheadPhoto}>
                <Image
                  src={content.image.src}
                  alt={content.image.alt}
                  fill
                  sizes="(max-width: 760px) 100vw, 52vw"
                  preload
                  style={content.image.position ? { objectPosition: content.image.position } : undefined}
                />
              </div>
            )}
          </div>
        </section>

        <div className={`${home.shell} ${styles.priceContent}`}>
          {content.facts && content.facts.length > 0 && <FactStrip facts={content.facts} />}

          <section id="prices" className={`${styles.priceSection} ${direction.priceBlock}`} aria-labelledby={`${slug}-prices`}>
            <h2 id={`${slug}-prices`} className={`${home.title} ${styles.sectionTitle}`}>{content.prices.title}</h2>
            <div className={`${styles.disclosureList} ${direction.priceTableWrap}`}>
              <table className={`${styles.priceTable} ${head.length > 2 ? direction.stackedTable : ""}`}>
                <thead>
                  <tr>
                    {head.map((cell) => (
                      <th key={cell} scope="col">{cell}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {content.prices.rows.map((row) => (
                    <tr key={row.name}>
                      <th scope="row">
                        {row.href ? (
                          <Link href={row.href} className={direction.rowLink}>
                            {row.name}
                          </Link>
                        ) : (
                          row.name
                        )}
                      </th>
                      {(row.cells ?? [row.price ?? ""]).map((cell, index) => (
                        <td key={index} className={direction.priceCell} data-label={head[index + 1]}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.priceNotice}>
              {content.prices.note} Уточнить стоимость можно по телефону <a href={`tel:${phone}`}>{phone}</a>.
            </p>
          </section>

          {afterPrices}

          <section className={`${styles.priceSection} ${styles.laserEquipment}`} aria-labelledby={`${slug}-doctor`}>
            <Image
              src={content.performer.photo}
              alt={content.performer.alt}
              width={1160}
              height={1547}
              sizes="(max-width: 699px) 100vw, 42vw"
            />
            <div>
              <h2 id={`${slug}-doctor`} className={`${home.title} ${styles.sectionTitle}`}>
                {content.performer.heading ?? "Кто проводит процедуру"}
              </h2>
              <p className={styles.sectionDescription}>{content.performer.text}</p>
              <Link href={content.performer.href} className={home.textLink}>
                {content.performer.linkLabel} <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </section>

          {content.sections.map((entry, index) =>
            Array.isArray(entry) ? (
              <section key={index} className={styles.priceSection} aria-label={`${entry[0].title}. ${entry[1].title}`}>
                <div className={direction.cardColumns}>
                  <TextSection section={entry[0]} card />
                  <TextSection section={entry[1]} card />
                </div>
              </section>
            ) : (
              <section key={index} className={styles.priceSection} aria-label={(entry as DirectionTextSection).title}>
                <TextSection section={entry as DirectionTextSection} />
              </section>
            )
          )}

          {content.contraindications && (
          <section className={`${styles.priceSection} ${direction.contraindications}`} aria-labelledby={`${slug}-contra`}>
            <h2 id={`${slug}-contra`} className={`${home.title} ${styles.sectionTitle}`}>Противопоказания</h2>
            <p className={direction.bodyText}>{content.contraindications?.intro}</p>
            <ul className={direction.bulletList}>
              {content.contraindications?.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
            <p className={direction.bodyText}>
              {content.contraindications?.note} <a href={`tel:${phone}`}>{phone}</a>
            </p>
          </section>
          )}

          {beforeFaq}

          <section className={styles.priceSection} aria-labelledby={`${slug}-faq`}>
            <h2 id={`${slug}-faq`} className={`${home.title} ${styles.sectionTitle}`}>Частые вопросы</h2>
            <div className={styles.disclosureList}>
              {content.questions.map(({ question, answer }) => (
                <details key={question}>
                  <summary>{question}</summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </section>

          <section className={`${styles.priceSection} ${styles.laserVisit}`} aria-labelledby={`${slug}-visit`}>
            <h2 id={`${slug}-visit`} className={`${home.title} ${styles.sectionTitle}`}>Запись и адрес</h2>
            <a href={buildDirectionsUrl(address)} className={home.textLink}>
              <MapPin size={16} aria-hidden="true" /> {address}
            </a>
            <div className={styles.introActions}>
              <Link href={content.bookingHref} className={home.buttonBrass}>
                {content.bookingLabel} <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <a href={`tel:${phone}`} className={home.textLink}>
                <Phone size={16} aria-hidden="true" /> {phone}
              </a>
            </div>
          </section>

          {related && <RelatedDirections currentPath={content.path} title={related.title} links={related.links} />}
          <RelatedDirections currentPath={content.parent?.path ?? content.path} />

          <p className={direction.medicalWarning} role="note">{MEDICAL_WARNING}</p>
        </div>
      </main>
    </ClinicPage>
  );
}

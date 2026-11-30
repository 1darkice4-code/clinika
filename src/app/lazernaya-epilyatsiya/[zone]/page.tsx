import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DirectionLanding } from "@/components/direction/direction-landing";
import { PromoBanner } from "@/components/promo/promo-banner";
import { ReviewsBlock } from "@/components/reviews/reviews-block";
import { directionMetadata } from "@/content/directions/metadata";
import { buildLaserZonePage } from "@/content/laser-zones/build";
import { LASER_ZONE_LINKS, LASER_ZONE_PAGES } from "@/content/laser-zones/pages";
import { getPublicContacts } from "@/domain/booking/public-catalog";
import { loadPriceCatalog } from "@/domain/service/price-catalog";

type PageProps = { params: Promise<{ zone: string }> };

export const dynamic = "force-dynamic";

/** Страница зоны с ценами из прайса в CRM. */
async function findPage(zone: string) {
  const spec = LASER_ZONE_PAGES.find((page) => page.path.endsWith(`/${zone}`));
  return spec ? buildLaserZonePage(spec, await loadPriceCatalog()) : undefined;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const page = await findPage((await params).zone);
  return page ? directionMetadata(page.content) : {};
}

export default async function LaserZonePage({ params }: PageProps) {
  const page = await findPage((await params).zone);
  if (!page) notFound();
  const contacts = await getPublicContacts();
  return (
    <DirectionLanding
      content={page.content}
      offers={page.offers}
      contacts={contacts}
      related={{ title: "Лазерная эпиляция других зон", links: LASER_ZONE_LINKS }}
      afterPrices={<PromoBanner />}
      beforeFaq={<ReviewsBlock title="Отзывы о лазерной эпиляции" specialistSlug="nina-andreevna" topic="laser" />}
    />
  );
}

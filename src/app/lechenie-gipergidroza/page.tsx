import { DirectionLanding } from "@/components/direction/direction-landing";
import { ReviewsBlock } from "@/components/reviews/reviews-block";
import { lechenieGipergidroza } from "@/content/directions/lechenie-gipergidroza";
import { directionMetadata } from "@/content/directions/metadata";
import { getPublicContacts } from "@/domain/booking/public-catalog";
import { catalogBotulinumRange, loadPriceCatalog } from "@/domain/service/price-catalog";

export async function generateMetadata() {
  return directionMetadata(lechenieGipergidroza(await loadPriceCatalog()));
}

export const dynamic = "force-dynamic";

export default async function HyperhidrosisPage() {
  const [contacts, catalog] = await Promise.all([getPublicContacts(), loadPriceCatalog()]);
  const content = lechenieGipergidroza(catalog);
  const { min, max } = catalogBotulinumRange(catalog, "hyperhidrosis");
  return (
    <DirectionLanding
      content={content}
      contacts={contacts}
      beforeFaq={<ReviewsBlock title="Отзывы пациентов" specialistSlug="svetlana-nersisyan" topic="cosmetology" />}
      offers={[
        { name: "Лечение гипергидроза ботулинотерапией — минимальная дозировка", price: min, url: content.bookingHref },
        { name: "Лечение гипергидроза ботулинотерапией — максимальная дозировка", price: max, url: content.bookingHref }
      ]}
    />
  );
}

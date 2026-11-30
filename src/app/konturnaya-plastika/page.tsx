import { DirectionLanding } from "@/components/direction/direction-landing";
import { ReviewsBlock } from "@/components/reviews/reviews-block";
import { konturnayaPlastika } from "@/content/directions/konturnaya-plastika";
import { directionMetadata } from "@/content/directions/metadata";
import { getPublicContacts } from "@/domain/booking/public-catalog";
import { loadPriceCatalog } from "@/domain/service/price-catalog";

export async function generateMetadata() {
  return directionMetadata(konturnayaPlastika(await loadPriceCatalog()));
}

export const dynamic = "force-dynamic";

export default async function ContourPlasticPage() {
  const [contacts, catalog] = await Promise.all([getPublicContacts(), loadPriceCatalog()]);
  const content = konturnayaPlastika(catalog);
  const offers = catalog.contour.flatMap((item) =>
    item.priceExact === null ? [] : [{ name: item.name, price: item.priceExact }]
  );
  return (
    <DirectionLanding
      content={content}
      contacts={contacts}
      offers={offers}
      beforeFaq={<ReviewsBlock title="Отзывы пациентов" specialistSlug="svetlana-nersisyan" topic="cosmetology" />}
    />
  );
}

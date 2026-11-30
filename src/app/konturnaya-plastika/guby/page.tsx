import { DirectionLanding } from "@/components/direction/direction-landing";
import { ReviewsBlock } from "@/components/reviews/reviews-block";
import { directionMetadata } from "@/content/directions/metadata";
import { uvelichenieGub } from "@/content/directions/uvelichenie-gub";
import { getPublicContacts } from "@/domain/booking/public-catalog";
import { loadPriceCatalog } from "@/domain/service/price-catalog";

export async function generateMetadata() {
  return directionMetadata(uvelichenieGub(await loadPriceCatalog()));
}

export const dynamic = "force-dynamic";

export default async function LipAugmentationPage() {
  const [contacts, catalog] = await Promise.all([getPublicContacts(), loadPriceCatalog()]);
  const content = uvelichenieGub(catalog);
  const offers = catalog.contour.flatMap((item) =>
    /липс|lips/i.test(item.name) && item.priceExact ? [{ name: item.name, price: item.priceExact }] : []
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

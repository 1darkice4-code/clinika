import { DirectionLanding } from "@/components/direction/direction-landing";
import { ReviewsBlock } from "@/components/reviews/reviews-block";
import { dermatologKosmetolog } from "@/content/directions/dermatolog-kosmetolog";
import { directionMetadata } from "@/content/directions/metadata";
import { getPublicContacts } from "@/domain/booking/public-catalog";
import { loadPriceCatalog } from "@/domain/service/price-catalog";

export async function generateMetadata() {
  return directionMetadata(dermatologKosmetolog(await loadPriceCatalog()));
}

export const dynamic = "force-dynamic";

export default async function DermatologistPage() {
  const [contacts, catalog] = await Promise.all([getPublicContacts(), loadPriceCatalog()]);
  const content = dermatologKosmetolog(catalog);
  const offers = catalog.consultations.flatMap((item) =>
    item.priceExact ? [{ name: item.name, price: item.priceExact, url: `/booking?booking=doctor&service=${item.slug}` }] : []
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

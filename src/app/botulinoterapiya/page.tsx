import { DirectionLanding } from "@/components/direction/direction-landing";
import { ReviewsBlock } from "@/components/reviews/reviews-block";
import { botulinoterapiya } from "@/content/directions/botulinoterapiya";
import { directionMetadata } from "@/content/directions/metadata";
import { getPublicContacts } from "@/domain/booking/public-catalog";
import { catalogBotulinumRange, loadPriceCatalog } from "@/domain/service/price-catalog";

export async function generateMetadata() {
  return directionMetadata(botulinoterapiya(await loadPriceCatalog()));
}

export const dynamic = "force-dynamic";

export default async function BotulinumTherapyPage() {
  const [contacts, catalog] = await Promise.all([getPublicContacts(), loadPriceCatalog()]);
  const content = botulinoterapiya(catalog);
  const { min } = catalogBotulinumRange(catalog, "wrinkles");
  return (
    <DirectionLanding
      content={content}
      contacts={contacts}
      beforeFaq={<ReviewsBlock title="Отзывы пациентов" specialistSlug="svetlana-nersisyan" topic="cosmetology" />}
      offers={[
        {
          name: "Коррекция мимических морщин ботулинотерапией",
          price: min,
          unitText: "за 1 единицу препарата",
          url: content.bookingHref
        }
      ]}
    />
  );
}

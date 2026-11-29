import { ArrowRight, Star } from "lucide-react";
import Link from "next/link";
import styles from "@/app/clinic-pages.module.css";
import home from "@/app/home.module.css";
import { getPublishedReviews, type PublicReview } from "@/domain/review/public-reviews";
import list from "./reviews.module.css";

const dateFormat = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "Asia/Chita" });

export function ReviewCards({ reviews }: { reviews: PublicReview[] }) {
  return (
    <div className={list.list}>
      {reviews.map((review) => (
        <article key={review.id} className={list.card}>
          <div className={list.top}>
            <span className={list.stars} role="img" aria-label={`Оценка ${review.rating} из 5`}>
              {Array.from({ length: 5 }, (_, index) => (
                <Star key={index} aria-hidden="true" size={16} fill={index < review.rating ? "currentColor" : "none"} />
              ))}
            </span>
            {review.source && <span className={list.source}>{review.source}</span>}
          </div>
          <p className={list.text}>{review.text}</p>
          <div className={list.meta}>
            <span className={list.avatar} aria-hidden="true">
              {review.name.trim().charAt(0).toUpperCase()}
            </span>
            <span className={list.author}>
              <strong>{review.name}</strong>
              <span>{dateFormat.format(review.date)}</span>
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

/**
 * Отзывы о специалисте или клинике. Показывает только опубликованные администратором отзывы;
 * пока их нет — приглашение оставить первый.
 */
/** Пока опубликовано меньше отзывов, блок не показывается — пустой список работает против клиники. */
export const MIN_REVIEWS_TO_SHOW = 3;

export async function ReviewsBlock({
  title,
  specialistSlug,
  topic = "laser",
  limit = 6
}: {
  title: string;
  specialistSlug?: string;
  topic?: "laser" | "cosmetology" | "clinic";
  limit?: number;
}) {
  const reviews = await getPublishedReviews({ specialistSlug, limit });
  if (reviews.length < MIN_REVIEWS_TO_SHOW) {
    return (
      <p className={list.invite}>
        Были у нас на процедуре?{" "}
        <Link href={`/otzyvy?o=${topic}#form`} className={home.textLink}>
          Расскажите, как всё прошло <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </p>
    );
  }
  return (
    <section className={styles.priceSection} aria-labelledby={`reviews-${topic}`}>
      <h2 id={`reviews-${topic}`} className={`${home.title} ${styles.sectionTitle}`}>{title}</h2>
      {reviews.length > 0 ? (
        <ReviewCards reviews={reviews} />
      ) : (
        <p className={list.empty}>
          Здесь будут отзывы пациентов. Если вы уже были у нас, расскажите о своём опыте — это поможет другим выбрать клинику.
        </p>
      )}
      <div className={list.actions}>
        <Link href={`/otzyvy?o=${topic}#form`} className={home.textLink}>
          Оставить отзыв <ArrowRight size={15} aria-hidden="true" />
        </Link>
        {reviews.length > 0 && (
          <Link href="/otzyvy" className={home.textLink}>
            Все отзывы <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>
    </section>
  );
}

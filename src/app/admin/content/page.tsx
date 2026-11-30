import { redirect } from "next/navigation";

/** Раздел «Контент» стал «Отзывами»: старые ссылки ведут туда. */
export default function ContentPage() {
  redirect("/admin/reviews");
}

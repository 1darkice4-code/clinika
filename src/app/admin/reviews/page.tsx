import { MessageSquareQuote } from "lucide-react";
import type { ReviewStatus } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { AccessDenied } from "@/components/admin/access-denied";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters } from "@/components/admin/list-filters";
import { ReviewBoard } from "@/components/admin/review-board";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { can, hasPermission } from "@/domain/auth/rbac";
import { prisma } from "@/lib/prisma";

const tabs: { value: string; label: string; status: ReviewStatus | null }[] = [
  { value: "published", label: "На сайте", status: "PUBLISHED" },
  { value: "pending", label: "На модерации", status: "PENDING" },
  { value: "rejected", label: "Сняты", status: "REJECTED" },
  { value: "all", label: "Все", status: null }
];

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await getCurrentUser();
  if (!can(user, permissions.contentRead)) return <AccessDenied />;
  const canWrite = hasPermission(user, permissions.contentWrite);

  const requested = (await searchParams).show;
  const counts = await prisma.review.groupBy({ by: ["status"], _count: true });
  const countOf = (status: ReviewStatus) => counts.find((item) => item.status === status)?._count ?? 0;
  // Если есть отзывы на модерации — открываем их первыми.
  const fallback = countOf("PENDING") > 0 ? "pending" : "published";
  const tab = tabs.find((item) => item.value === requested) ?? tabs.find((item) => item.value === fallback)!;

  const [reviews, services, specialists] = await Promise.all([
    prisma.review.findMany({
      where: tab.status ? { status: tab.status } : {},
      orderBy: { reviewDate: "desc" },
      include: { service: { select: { name: true } }, specialist: { select: { firstName: true, lastName: true } } },
      take: 200
    }),
    prisma.service.findMany({
      where: { deletedAt: null, isActive: true },
      select: { id: true, name: true },
      orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }]
    }),
    prisma.specialist.findMany({
      where: { deletedAt: null },
      select: { id: true, firstName: true, lastName: true },
      orderBy: { sortOrder: "asc" }
    })
  ]);

  const monthYear = new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

  return (
    <ReviewBoard
      rows={reviews.map((review) => ({
        id: review.id,
        clientDisplayName: review.clientDisplayName,
        text: review.text,
        rating: review.rating,
        reviewDate: review.reviewDate.toISOString().slice(0, 10),
        dateLabel: monthYear.format(review.reviewDate),
        source: review.source,
        status: review.status,
        serviceId: review.serviceId,
        serviceName: review.service?.name ?? null,
        specialistId: review.specialistId,
        specialistName: review.specialist ? `${review.specialist.firstName} ${review.specialist.lastName}` : null
      }))}
      services={services}
      specialists={specialists.map((item) => ({ id: item.id, name: `${item.firstName} ${item.lastName}` }))}
      canWrite={canWrite}
      toolbar={
        <ListFilters
          basePath="/admin/reviews"
          values={{ show: tab.value }}
          tabs={{
            name: "show",
            // Вкладка по умолчанию зависит от данных, поэтому она всегда явно в адресе.
            explicit: true,
            options: tabs.map((item) => ({
              value: item.value,
              label: item.label,
              count: item.status && item.status !== "REJECTED" ? countOf(item.status) : undefined
            }))
          }}
        />
      }
      emptyState={
        <EmptyState
          icon={MessageSquareQuote}
          title="Отзывов нет"
          description={canWrite ? "Добавьте отзыв, например перенесите его с Яндекс Карт или 2ГИС." : "Здесь появятся отзывы."}
        />
      }
    />
  );
}

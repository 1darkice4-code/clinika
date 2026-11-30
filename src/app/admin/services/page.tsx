import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters } from "@/components/admin/list-filters";
import { ServiceCatalog, type ServiceRow } from "@/components/admin/service-catalog";
import { isUnbookable } from "@/domain/catalog/service-rules";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { prisma } from "@/lib/prisma";

const tabs = [
  { value: "all", label: "Все" },
  { value: "unbookable", label: "Без исполнителя" },
  { value: "hidden", label: "Скрытые" }
];

export default async function AdminServicesPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; category?: string; show?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, permissions.contentRead)) return <AccessDenied />;
  const canWrite = hasPermission(user, permissions.contentWrite);

  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const show = tabs.some((tab) => tab.value === params.show) ? params.show! : "all";

  const where: Prisma.ServiceWhereInput = {
    deletedAt: null,
    ...(params.category ? { categoryId: params.category } : {}),
    ...(query ? { name: { contains: query, mode: "insensitive" } } : {}),
    ...(show === "hidden" ? { isActive: false } : {})
  };

  const [categories, services, resources, specialists] = await Promise.all([
    prisma.serviceCategory.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, sortOrder: true }
    }),
    prisma.service.findMany({
      where,
      include: {
        category: { select: { name: true, sortOrder: true } },
        requiresResource: { select: { name: true } },
        specialistServices: {
          where: { isActive: true, specialist: { deletedAt: null, isActive: true } },
          include: { specialist: { select: { firstName: true, lastName: true } } }
        }
      },
      orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }, { name: "asc" }]
    }),
    prisma.resource.findMany({
      where: { deletedAt: null, isActive: true },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
    }),
    prisma.specialist.findMany({
      where: { deletedAt: null, isActive: true },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ sortOrder: "asc" }, { lastName: "asc" }]
    })
  ]);

  const allRows: ServiceRow[] = services.map((service) => ({
    id: service.id,
    name: service.name,
    slug: service.slug,
    categoryId: service.categoryId,
    categoryName: service.category.name,
    shortDescription: service.shortDescription,
    fullDescription: service.fullDescription,
    priceFrom: service.priceFrom,
    priceExact: service.priceExact,
    durationMinutes: service.durationMinutes,
    bufferBeforeMinutes: service.bufferBeforeMinutes,
    bufferAfterMinutes: service.bufferAfterMinutes,
    contraindications: service.contraindications,
    disclaimer: service.disclaimer,
    isActive: service.isActive,
    sortOrder: service.sortOrder,
    requiresResourceId: service.requiresResourceId,
    resourceName: service.requiresResource?.name ?? null,
    specialistIds: service.specialistServices.map((item) => item.specialistId),
    specialistNames: service.specialistServices.map(
      (item) => `${item.specialist.firstName} ${item.specialist.lastName}`
    )
  }));
  const unbookableCount = allRows.filter(isUnbookable).length;
  const rows = show === "unbookable" ? allRows.filter(isUnbookable) : allRows;

  return (
    <ServiceCatalog
      description={`Найдено: ${rows.length}. Цены, длительность и кто оказывает услугу — в карточке «Изменить».`}
      toolbar={
        <>
          {unbookableCount > 0 && show !== "unbookable" && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              Услуг без исполнителя: {unbookableCount}. Они показаны на сайте, но записаться на них нельзя.{" "}
              <Link href="/admin/services?show=unbookable" className="font-semibold underline">
                Показать
              </Link>
            </p>
          )}
          <ListFilters
            basePath="/admin/services"
            values={{ show: show === "all" ? undefined : show, q: query || undefined, category: params.category }}
            tabs={{
              name: "show",
              options: tabs.map((tab) => ({
                ...tab,
                count: tab.value === "unbookable" ? unbookableCount : undefined
              }))
            }}
            fields={[
              { kind: "search", name: "q", placeholder: "Название услуги" },
              {
                kind: "select",
                name: "category",
                label: "Все категории",
                options: categories.map((category) => ({ value: category.id, label: category.name }))
              }
            ]}
          />
        </>
      }
      emptyState={
        <EmptyState
          icon={Sparkles}
          title="Ничего не найдено"
          description={show === "unbookable" ? "У всех показанных услуг есть исполнитель." : "Измените поиск или фильтры."}
        />
      }
      rows={rows}
      categories={categories.map(({ id, name }) => ({ id, name }))}
      resources={resources}
      specialists={specialists.map((item) => ({ id: item.id, name: `${item.firstName} ${item.lastName}` }))}
      canWrite={canWrite}
    />
  );
}

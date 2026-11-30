import { prisma } from "@/lib/prisma";

export type BookingServiceOption = {
  id: string;
  name: string;
  category: string;
  price: number | null;
  durationMinutes: number;
  usesResource: boolean;
  /** Врачи услуги или операторы аппарата. */
  performers: { id: string; name: string }[];
};

/** Услуги для формы записи в CRM вместе с теми, кто может их оказать. */
export async function loadBookingServiceOptions(): Promise<BookingServiceOption[]> {
  const services = await prisma.service.findMany({
    where: { isActive: true, deletedAt: null, category: { isActive: true, deletedAt: null } },
    orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    include: {
      category: { select: { name: true } },
      specialistServices: {
        where: { isActive: true, specialist: { isActive: true, deletedAt: null } },
        include: { specialist: { select: { id: true, firstName: true, lastName: true } } }
      },
      requiresResource: {
        include: {
          operators: {
            where: { isActive: true, specialist: { isActive: true, deletedAt: null } },
            include: { specialist: { select: { id: true, firstName: true, lastName: true } } }
          }
        }
      }
    }
  });

  const name = (specialist: { firstName: string; lastName: string }) =>
    `${specialist.firstName} ${specialist.lastName}`.trim();

  return services.map((service) => ({
    id: service.id,
    name: service.name,
    category: service.category.name,
    price: service.priceExact ?? service.priceFrom,
    durationMinutes: service.durationMinutes,
    usesResource: Boolean(service.requiresResourceId),
    performers: service.requiresResource
      ? service.requiresResource.operators.map((operator) => ({
          id: operator.specialist.id,
          name: name(operator.specialist)
        }))
      : service.specialistServices.map((item) => ({
          id: item.specialist.id,
          name: name(item.specialist)
        }))
  }));
}

export async function loadActiveChannels() {
  return prisma.marketingChannel.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true }
  });
}

export async function loadStaffUsers() {
  const users = await prisma.user.findMany({
    where: { status: "ACTIVE", deletedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true }
  });
  return users;
}

export async function clinicTimezone() {
  const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true } });
  return settings?.timezone ?? "Asia/Chita";
}

/** Услуги для продажи абонемента: со slug для подсказки цены курса из прайса. */
export async function loadPackageServiceOptions() {
  const services = await prisma.service.findMany({
    where: { isActive: true, deletedAt: null, category: { isActive: true, deletedAt: null } },
    orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      priceExact: true,
      priceFrom: true,
      coursePrice4: true,
      coursePrice6: true,
      coursePrice10: true
    }
  });
  return services.map((service) => ({
    id: service.id,
    name: service.name,
    slug: service.slug,
    price: service.priceExact ?? service.priceFrom,
    coursePrices:
      service.coursePrice4 || service.coursePrice6 || service.coursePrice10
        ? { four: service.coursePrice4, six: service.coursePrice6, ten: service.coursePrice10 }
        : null
  }));
}

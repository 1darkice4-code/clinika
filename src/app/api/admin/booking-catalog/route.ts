import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** Услуги и исполнители для окна «Новая запись» в CRM. */
export async function GET() {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.appointmentsWrite);

    const [categories, specialists, resources] = await Promise.all([
      prisma.serviceCategory.findMany({
        where: { isActive: true, deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: {
          name: true,
          services: {
            where: { isActive: true, deletedAt: null },
            orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
            select: {
              id: true,
              name: true,
              durationMinutes: true,
              priceExact: true,
              priceFrom: true,
              requiresResourceId: true,
              specialistServices: {
                where: { isActive: true, specialist: { isActive: true, deletedAt: null } },
                select: { specialistId: true }
              }
            }
          }
        }
      }),
      prisma.specialist.findMany({
        where: { isActive: true, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { lastName: "asc" }],
        select: { id: true, firstName: true, lastName: true }
      }),
      prisma.resource.findMany({
        where: { isActive: true, deletedAt: null },
        select: { id: true, name: true }
      })
    ]);

    const resourceNames = new Map(resources.map((resource) => [resource.id, resource.name]));
    return jsonOk({
      services: categories.flatMap((category) =>
        category.services.map((service) => ({
          id: service.id,
          name: service.name,
          category: category.name,
          durationMinutes: service.durationMinutes,
          price: service.priceExact ?? service.priceFrom,
          priceIsFrom: service.priceExact === null && service.priceFrom !== null,
          resourceId: service.requiresResourceId,
          resourceName: service.requiresResourceId
            ? (resourceNames.get(service.requiresResourceId) ?? null)
            : null,
          specialistIds: service.specialistServices.map((item) => item.specialistId)
        }))
      ),
      specialists: specialists.map((specialist) => ({
        id: specialist.id,
        name: `${specialist.firstName} ${specialist.lastName}`
      }))
    });
  } catch (error) {
    return jsonError(error);
  }
}

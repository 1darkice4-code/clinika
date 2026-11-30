import type { Prisma } from "@prisma/client/index";

/**
 * Связи «специалист — услуга» меняются точечно: оставшиеся строки сохраняют
 * индивидуальные цену и длительность, лишние удаляются, новые добавляются.
 */
async function sync(
  tx: Prisma.TransactionClient,
  where: { serviceId: string } | { specialistId: string },
  pairs: { specialistId: string; serviceId: string }[]
) {
  const keep = pairs.map((pair) => ("serviceId" in where ? pair.specialistId : pair.serviceId));
  await tx.specialistService.deleteMany({
    where: {
      ...where,
      ...("serviceId" in where ? { specialistId: { notIn: keep } } : { serviceId: { notIn: keep } })
    }
  });
  if (pairs.length === 0) return;
  await tx.specialistService.createMany({
    data: pairs.map((pair) => ({ ...pair, isActive: true })),
    skipDuplicates: true
  });
  await tx.specialistService.updateMany({
    where: {
      ...where,
      ...("serviceId" in where ? { specialistId: { in: keep } } : { serviceId: { in: keep } })
    },
    data: { isActive: true }
  });
}

export function syncServiceSpecialists(
  tx: Prisma.TransactionClient,
  serviceId: string,
  specialistIds: string[]
) {
  return sync(
    tx,
    { serviceId },
    [...new Set(specialistIds)].map((specialistId) => ({ specialistId, serviceId }))
  );
}

export function syncSpecialistServices(
  tx: Prisma.TransactionClient,
  specialistId: string,
  serviceIds: string[]
) {
  return sync(
    tx,
    { specialistId },
    [...new Set(serviceIds)].map((serviceId) => ({ specialistId, serviceId }))
  );
}

import type { PrismaClient } from "@prisma/client/index";
import { LASER_SPECIALIST } from "./laser-specialist";

/**
 * Обновляет имя (с фамилией) и описание специалиста по лазерной эпиляции.
 * Если записи ещё нет — создаёт её с данными клиники.
 */
export async function publishLaserSpecialist(prisma: PrismaClient) {
  const existing = await prisma.specialist.findUnique({ where: { slug: LASER_SPECIALIST.slug } });
  if (existing) {
    return prisma.specialist.update({
      where: { id: existing.id },
      data: {
        firstName: LASER_SPECIALIST.firstName,
        lastName: LASER_SPECIALIST.lastName,
        description: LASER_SPECIALIST.description
      }
    });
  }
  return prisma.specialist.create({
    data: {
      slug: LASER_SPECIALIST.slug,
      firstName: LASER_SPECIALIST.firstName,
      lastName: LASER_SPECIALIST.lastName,
      position: LASER_SPECIALIST.position,
      specialization: LASER_SPECIALIST.specialization,
      experienceYears: LASER_SPECIALIST.experienceYears,
      education: LASER_SPECIALIST.education,
      description: LASER_SPECIALIST.description,
      sortOrder: LASER_SPECIALIST.sortOrder,
      isActive: true
    }
  });
}

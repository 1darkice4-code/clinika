import type { Prisma } from "@prisma/client/index";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/domain/booking/overlap";

type Db = Prisma.TransactionClient;

/**
 * Оператор аппарата для записи без исполнителя. Если аппаратом работает ровно один активный
 * специалист и в это время он свободен, запись сразу получает его. Иначе — `null`,
 * оператора назначат в карточке записи.
 */
export async function pickSoleOperator(
  tx: Db,
  resourceId: string,
  startsAtUtc: Date,
  endsAtUtc: Date
): Promise<string | null> {
  const operators = await tx.resourceOperator.findMany({
    where: { resourceId, isActive: true, specialist: { isActive: true, deletedAt: null } },
    select: { specialistId: true }
  });
  if (operators.length !== 1) return null;
  const specialistId = operators[0]!.specialistId;
  const overlap = { startsAtUtc: { lt: endsAtUtc }, endsAtUtc: { gt: startsAtUtc } };
  const busy = await tx.appointment.findFirst({
    where: {
      specialistId,
      deletedAt: null,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      ...overlap
    },
    select: { id: true }
  });
  if (busy) return null;
  const blocked = await tx.timeBlock.findFirst({
    where: { specialistId, ...overlap },
    select: { id: true }
  });
  return blocked ? null : specialistId;
}

import { permissions } from "@/config/permissions";
import { performerLabel } from "@/domain/appointment/appointment-labels";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.appointmentsRead);
    const { id } = await context.params;

    const appointment = await prisma.appointment.findFirst({
      where: { id, deletedAt: null },
      include: {
        client: true,
        service: true,
        specialist: true,
        resource: {
          include: {
            operators: {
              where: { isActive: true, specialist: { isActive: true, deletedAt: null } },
              include: { specialist: { select: { id: true, firstName: true, lastName: true } } }
            }
          }
        },
        statusHistory: {
          orderBy: { createdAt: "desc" },
          take: 20,
          include: { changedByUser: { select: { name: true } } }
        }
      }
    });
    if (!appointment) throw new NotFoundError("Запись не найдена");

    const canWrite = hasPermission(user, permissions.appointmentsWrite);
    // Специалист без права редактирования видит только свои записи.
    if (!canWrite && appointment.specialistId !== user?.specialistId) throw new ForbiddenError();

    return jsonOk({
      id: appointment.id,
      publicNumber: appointment.publicNumber,
      status: appointment.status,
      startsAtUtc: appointment.startsAtUtc.toISOString(),
      endsAtUtc: appointment.endsAtUtc.toISOString(),
      timezone: appointment.clinicTimezone,
      price: appointment.priceAtBooking,
      source: appointment.source,
      clientComment: appointment.clientComment,
      internalComment: appointment.internalComment,
      cancelReason: appointment.cancelReason,
      canWrite,
      client: {
        id: appointment.client.id,
        name: `${appointment.client.firstName} ${appointment.client.lastName ?? ""}`.trim(),
        phone: appointment.client.phone
      },
      service: { id: appointment.service.id, name: appointment.service.name },
      specialistId: appointment.specialistId,
      resourceId: appointment.resourceId,
      performer: performerLabel(appointment),
      operatorOptions: appointment.resource
        ? appointment.resource.operators.map((operator) => ({
            id: operator.specialistId,
            label: `${operator.specialist.firstName} ${operator.specialist.lastName}`
          }))
        : null,
      history: appointment.statusHistory.map((item) => ({
        id: item.id,
        toStatus: item.toStatus,
        reason: item.reason,
        userName: item.changedByUser?.name ?? null,
        createdAt: item.createdAt.toISOString()
      }))
    });
  } catch (error) {
    return jsonError(error);
  }
}

import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { checkPromo, normalizePromoCode, promoDiscount } from "@/domain/promo/promo-code";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  discountAmount: z.number().int().nonnegative().max(10_000_000).optional(),
  /** Строка — применить промокод, null — убрать промокод и его скидку. */
  promoCode: z.string().trim().max(32).nullable().optional(),
  internalComment: z.string().trim().max(2000).nullable().optional(),
  reviewRequested: z.boolean().optional(),
  reminderSent: z.boolean().optional()
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.appointmentsWrite);
    const { id } = await context.params;
    const input = schema.parse(await request.json());

    const updated = await prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findFirst({ where: { id, deletedAt: null } });
      if (!appointment) throw new NotFoundError("Запись не найдена");
      const price = appointment.priceAtBooking ?? 0;
      const data: {
        discountAmount?: number;
        promoCodeId?: string | null;
        internalComment?: string | null;
        reviewRequestedAt?: Date | null;
        reminderSentAt?: Date | null;
      } = {};

      if (input.promoCode === null) {
        data.promoCodeId = null;
        data.discountAmount = 0;
      } else if (input.promoCode) {
        const promo = await tx.promoCode.findUnique({
          where: { code: normalizePromoCode(input.promoCode) }
        });
        if (!promo) throw new ValidationError("Промокод не найден");
        const usedCount = await tx.appointment.count({
          where: {
            promoCodeId: promo.id,
            id: { not: id },
            deletedAt: null,
            status: { notIn: ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"] }
          }
        });
        const visits = await tx.appointment.count({
          where: {
            clientId: appointment.clientId,
            id: { not: id },
            status: { in: ["ARRIVED", "COMPLETED"] }
          }
        });
        const check = checkPromo(promo, { now: new Date(), usedCount, isNewClient: visits === 0 });
        if (!check.ok) throw new ValidationError(check.reason);
        data.promoCodeId = promo.id;
        data.discountAmount = promoDiscount(price, promo);
      }
      if (input.discountAmount !== undefined)
        data.discountAmount = Math.min(input.discountAmount, price);
      if (input.internalComment !== undefined) data.internalComment = input.internalComment || null;
      if (input.reviewRequested !== undefined)
        data.reviewRequestedAt = input.reviewRequested ? new Date() : null;
      if (input.reminderSent !== undefined)
        data.reminderSentAt = input.reminderSent ? new Date() : null;

      const result = await tx.appointment.update({ where: { id }, data });
      await writeAudit({
        tx,
        userId: user.id,
        action: "appointment.update",
        entityType: "Appointment",
        entityId: id,
        description: "Запись изменена",
        beforeJson: {
          discountAmount: appointment.discountAmount,
          promoCodeId: appointment.promoCodeId
        },
        afterJson: { discountAmount: result.discountAmount, promoCodeId: result.promoCodeId }
      });
      return result;
    });
    return jsonOk({ appointment: { id: updated.id } });
  } catch (error) {
    return jsonError(error);
  }
}


import { performerLabel } from "@/domain/appointment/appointment-labels";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { ForbiddenError } from "@/lib/errors";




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

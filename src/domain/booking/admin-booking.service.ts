import { nanoid } from "nanoid";
import { Prisma } from "@prisma/client/index";
import { z } from "zod";
import type { AuthUser } from "@/domain/auth/rbac";
import { writeAudit } from "@/domain/audit/audit.service";
import { clientNameSchema, phoneSchema } from "@/domain/client/client.schemas";
import { normalizePhone } from "@/domain/client/phone";
import { getAvailableSlotOrThrow, getSlotGrid } from "@/domain/schedule/schedule.service";
import { formatDateInTimezone } from "@/lib/date-time";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

/** Администратор записывает без «минимум за N часов» и на год вперёд. */
const ADMIN_MAX_HORIZON_DAYS = 365;

export const ADMIN_SOURCE = "Администратор";

type Db = Prisma.TransactionClient | typeof prisma;

/** Настройки расчёта слотов для CRM: публичные ограничения сайта не действуют. */
export async function getAdminSlotSettings(db: Db = prisma) {
  const settings = await db.clinicSettings.findFirst({ select: { timezone: true } });
  if (!settings) throw new NotFoundError("Настройки клиники не найдены");
  return {
    timezone: settings.timezone,
    bookingMinLeadMinutes: 0,
    bookingMaxHorizonDays: ADMIN_MAX_HORIZON_DAYS
  };
}

export const adminSlotQuerySchema = z.object({
  serviceId: z.string().min(1),
  specialistId: z.string().min(1).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  excludeAppointmentId: z.string().min(1).optional()
});

export async function getAdminSlots(input: z.infer<typeof adminSlotQuerySchema>) {
  const settings = await getAdminSlotSettings();
  return getSlotGrid(
    {
      serviceId: input.serviceId,
      specialistId: input.specialistId,
      dateFrom: input.date,
      dateTo: input.date,
      excludeAppointmentId: input.excludeAppointmentId
    },
    { settings }
  );
}

export const newClientSchema = z.object({
  firstName: clientNameSchema,
  lastName: z.string().trim().max(80).optional(),
  phone: phoneSchema
});

export const createAdminAppointmentSchema = z
  .object({
    clientId: z.string().min(1).optional(),
    newClient: newClientSchema.optional(),
    serviceId: z.string().min(1),
    specialistId: z.string().min(1).optional(),
    startsAtUtc: z.string().datetime(),
    comment: z.string().trim().max(1000).optional(),
    leadId: z.string().min(1).optional()
  })
  .refine((value) => Boolean(value.clientId) !== Boolean(value.newClient), {
    message: "Выберите клиента или заполните данные нового"
  });

export type CreateAdminAppointmentInput = z.infer<typeof createAdminAppointmentSchema>;

/** Postgres exclusion-constraint violation (GiST no-overlap guard). */
export function isOverlapViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2010" || error.code === "P2002") &&
    JSON.stringify(error.meta ?? {}).includes("no_overlap")
  );
}

/** Существующий клиент по id либо поиск/создание по телефону (имя не затирается). */
export async function resolveClient(
  tx: Prisma.TransactionClient,
  input: { clientId?: string; newClient?: z.infer<typeof newClientSchema> }
) {
  if (input.clientId) {
    const client = await tx.client.findFirst({ where: { id: input.clientId, deletedAt: null } });
    if (!client) throw new NotFoundError("Клиент не найден");
    return client;
  }
  const draft = input.newClient!;
  const normalizedPhone = normalizePhone(draft.phone);
  const existing = await tx.client.findUnique({ where: { normalizedPhone } });
  if (existing) {
    if (existing.deletedAt) {
      return tx.client.update({ where: { id: existing.id }, data: { deletedAt: null } });
    }
    return existing;
  }
  return tx.client.create({
    data: {
      firstName: draft.firstName,
      lastName: draft.lastName || null,
      phone: draft.phone,
      normalizedPhone
    }
  });
}

/**
 * Запись, созданная сотрудником из CRM (звонок, визит, мессенджер). В отличие от
 * публичной записи: сразу подтверждена, доступна на сегодня, не требует согласий
 * с сайта и не шлёт клиенту уведомление о создании.
 */
export async function createAdminAppointment(input: CreateAdminAppointmentInput, user: AuthUser) {
  try {
    return await prisma.$transaction(async (tx) => {
      const service = await tx.service.findFirst({
        where: { id: input.serviceId, isActive: true, deletedAt: null }
      });
      if (!service) throw new NotFoundError("Услуга не найдена");

      const resourceId = service.requiresResourceId;
      let specialistService = null;
      if (!resourceId) {
        if (!input.specialistId) throw new ValidationError("Выберите специалиста");
        specialistService = await tx.specialistService.findFirst({
          where: {
            serviceId: service.id,
            specialistId: input.specialistId,
            isActive: true,
            specialist: { isActive: true, deletedAt: null }
          }
        });
        if (!specialistService) throw new ConflictError("Специалист не оказывает выбранную услугу");
      }

      const settings = await getAdminSlotSettings(tx);
      const startsAtUtc = new Date(input.startsAtUtc);
      const lockDate = formatDateInTimezone(startsAtUtc, settings.timezone);
      const lockOwnerId = resourceId ?? input.specialistId!;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockOwnerId}), hashtext(${lockDate}))`;

      const slot = await getAvailableSlotOrThrow(
        {
          serviceId: service.id,
          specialistId: resourceId ? undefined : input.specialistId,
          startsAtUtc: input.startsAtUtc
        },
        { tx, settings }
      );

      const client = await resolveClient(tx, input);

      const lead = input.leadId
        ? await tx.lead.findUnique({ where: { id: input.leadId } })
        : null;
      if (input.leadId && !lead) throw new NotFoundError("Заявка не найдена");
      if (lead && lead.clientId !== client.id) {
        throw new ConflictError("Заявка принадлежит другому клиенту");
      }

      const appointment = await tx.appointment.create({
        data: {
          publicNumber: `A-${nanoid(8).toUpperCase()}`,
          clientId: client.id,
          serviceId: service.id,
          specialistId: resourceId ? null : input.specialistId,
          resourceId: resourceId ?? null,
          leadId: lead?.id ?? null,
          startsAtUtc: slot.startsAtUtc,
          endsAtUtc: slot.endsAtUtc,
          clinicTimezone: slot.clinicTimezone,
          priceAtBooking: specialistService?.customPriceFrom ?? service.priceExact ?? service.priceFrom,
          currency: service.currency,
          source: lead?.source ?? ADMIN_SOURCE,
          attributionId: lead?.attributionId ?? null,
          internalComment: input.comment || null,
          status: "CONFIRMED",
          creationMethod: "ADMIN",
          createdByUserId: user.id
        }
      });

      await tx.appointmentStatusHistory.create({
        data: {
          appointmentId: appointment.id,
          toStatus: "CONFIRMED",
          changedByUserId: user.id,
          reason: lead ? `Создано из заявки ${lead.publicNumber}` : "Создано администратором"
        }
      });

      if (lead && !["BOOKED", "CLOSED"].includes(lead.status)) {
        await tx.lead.update({ where: { id: lead.id }, data: { status: "BOOKED" } });
        await tx.leadStatusHistory.create({
          data: {
            leadId: lead.id,
            fromStatus: lead.status,
            toStatus: "BOOKED",
            changedByUserId: user.id,
            reason: `Создана запись ${appointment.publicNumber}`
          }
        });
      }

      await writeAudit({
        tx,
        userId: user.id,
        action: "appointment.create.admin",
        entityType: "Appointment",
        entityId: appointment.id,
        description: "Запись создана администратором"
      });

      return appointment;
    });
  } catch (error) {
    if (isOverlapViolation(error)) {
      throw new ConflictError("Выбранное время уже занято. Обновите свободные окна.");
    }
    throw error;
  }
}

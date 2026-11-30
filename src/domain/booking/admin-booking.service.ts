import type { LeadStatus, Prisma } from "@prisma/client/index";
import { z } from "zod";
import { writeAudit } from "@/domain/audit/audit.service";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  isOverlapViolation,
  publicNumber
} from "@/domain/booking/overlap";
import { pickSoleOperator } from "@/domain/booking/laser-operator";
import { channelSourceKey } from "@/domain/client/client-admin.service";
import { normalizePhone } from "@/domain/client/phone";
import { checkPromo, normalizePromoCode, promoDiscount } from "@/domain/promo/promo-code";
import { getAvailableSlotOrThrow } from "@/domain/schedule/schedule.service";
import { addMinutes, formatDateInTimezone, localDateTimeToUtc } from "@/lib/date-time";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const adminAppointmentSchema = z
  .object({
    clientId: z.string().min(1).optional(),
    newClient: z
      .object({
        firstName: z.string().trim().min(1, "Укажите имя клиента").max(80),
        lastName: z.string().trim().max(80).optional(),
        phone: z.string().trim().min(5, "Укажите телефон клиента").max(32)
      })
      .optional(),
    serviceId: z.string().min(1, "Выберите услугу"),
    /** Врач для обычной услуги или оператор аппарата для лазера (необязательно). */
    specialistId: z.string().min(1).nullable().optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Выберите дату"),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Выберите время"),
    /** Записать на время вне сетки свободных окон (с проверкой пересечений). */
    allowOffGrid: z.boolean().default(false),
    status: z.enum(["PENDING_CONFIRMATION", "CONFIRMED"]).default("CONFIRMED"),
    promoCode: z.string().trim().max(32).optional().or(z.literal("")),
    discountAmount: z.number().int().nonnegative().max(10_000_000).nullable().optional(),
    leadId: z.string().min(1).optional(),
    channelId: z.string().min(1).nullable().optional(),
    internalComment: z.string().trim().max(2000).optional().or(z.literal(""))
  })
  .refine((value) => Boolean(value.clientId || value.newClient), {
    message: "Выберите клиента или добавьте нового",
    path: ["clientId"]
  });

export type AdminAppointmentInput = z.infer<typeof adminAppointmentSchema>;

type Db = Prisma.TransactionClient;

/** Настройки для расчёта окон в CRM: можно записать на сегодня и на год вперёд. */
export function adminScheduleSettings(settings: { timezone: string }) {
  return { timezone: settings.timezone, bookingMinLeadMinutes: 0, bookingMaxHorizonDays: 366 };
}

async function assertNoOverlap(
  tx: Db,
  owner: { resourceId: string | null; specialistId: string | null },
  startsAtUtc: Date,
  endsAtUtc: Date
) {
  const overlap = { startsAtUtc: { lt: endsAtUtc }, endsAtUtc: { gt: startsAtUtc } };
  const busy = await tx.appointment.findFirst({
    where: {
      deletedAt: null,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      ...(owner.resourceId
        ? { resourceId: owner.resourceId }
        : { specialistId: owner.specialistId }),
      ...overlap
    },
    select: { publicNumber: true }
  });
  if (busy) throw new ConflictError(`Время занято записью ${busy.publicNumber}`);
  const block = owner.resourceId
    ? await tx.resourceTimeBlock.findFirst({ where: { resourceId: owner.resourceId, ...overlap } })
    : await tx.timeBlock.findFirst({ where: { specialistId: owner.specialistId!, ...overlap } });
  if (block) throw new ConflictError(`Время закрыто: ${block.reason}`);
}

async function resolveClient(tx: Db, input: AdminAppointmentInput, sourceKey: string | null) {
  if (input.clientId) {
    const client = await tx.client.findFirst({ where: { id: input.clientId, deletedAt: null } });
    if (!client) throw new NotFoundError("Клиент не найден");
    return { client, isNew: false };
  }
  const newClient = input.newClient!;
  const normalizedPhone = normalizePhone(newClient.phone);
  const existing = await tx.client.findUnique({ where: { normalizedPhone } });
  if (existing) return { client: existing, isNew: false };
  const attribution = await tx.uTMAttribution.create({
    data: { source: sourceKey ?? "phone", conversionType: "APPOINTMENT", landingPage: "crm" }
  });
  const client = await tx.client.create({
    data: {
      firstName: newClient.firstName,
      lastName: newClient.lastName || null,
      phone: newClient.phone,
      normalizedPhone,
      firstAttributionId: attribution.id
    }
  });
  return { client, isNew: true };
}

const leadPathToBooked: Partial<Record<LeadStatus, LeadStatus[]>> = {
  NEW: ["IN_PROGRESS", "BOOKED"],
  IN_PROGRESS: ["BOOKED"],
  NO_CONTACT: ["IN_PROGRESS", "BOOKED"],
  WAITING_FOR_CLIENT: ["IN_PROGRESS", "BOOKED"]
};

async function markLeadBooked(tx: Db, leadId: string, clientId: string, userId: string | null) {
  const lead = await tx.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw new NotFoundError("Заявка не найдена");
  if (lead.clientId !== clientId) throw new ConflictError("Заявка принадлежит другому клиенту");
  let from = lead.status;
  for (const to of leadPathToBooked[lead.status] ?? []) {
    await tx.leadStatusHistory.create({
      data: {
        leadId,
        fromStatus: from,
        toStatus: to,
        changedByUserId: userId,
        reason: "Записан из CRM"
      }
    });
    from = to;
  }
  if (from !== lead.status) await tx.lead.update({ where: { id: leadId }, data: { status: from } });
}

export async function createAdminAppointment(input: AdminAppointmentInput, userId: string | null) {
  const settings = await prisma.clinicSettings.findFirst();
  if (!settings) throw new NotFoundError("Настройки клиники не найдены");
  const timezone = settings.timezone;
  const startsAtUtc = localDateTimeToUtc(input.date, input.time, timezone);

  try {
    return await prisma.$transaction(async (tx) => {
      const service = await tx.service.findFirst({
        where: { id: input.serviceId, isActive: true, deletedAt: null }
      });
      if (!service) throw new NotFoundError("Услуга не найдена");

      const resourceId = service.requiresResourceId;
      let specialistService: {
        customDurationMinutes: number | null;
        customPriceFrom: number | null;
      } | null = null;
      if (resourceId) {
        const resource = await tx.resource.findFirst({
          where: { id: resourceId, isActive: true, deletedAt: null }
        });
        if (!resource) throw new ConflictError("Аппарат для услуги недоступен");
        if (input.specialistId) {
          const operator = await tx.resourceOperator.findFirst({
            where: { resourceId, specialistId: input.specialistId, isActive: true }
          });
          if (!operator) throw new ConflictError("Этот специалист не оператор аппарата");
        }
      } else {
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

      const duration = specialistService?.customDurationMinutes ?? service.durationMinutes;
      const endsAtUtc = addMinutes(startsAtUtc, duration);
      const lockOwnerId = resourceId ?? input.specialistId!;
      const lockDate = formatDateInTimezone(startsAtUtc, timezone);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockOwnerId}), hashtext(${lockDate}))`;

      if (input.allowOffGrid) {
        await assertNoOverlap(
          tx,
          { resourceId, specialistId: resourceId ? null : input.specialistId! },
          startsAtUtc,
          endsAtUtc
        );
      } else {
        await getAvailableSlotOrThrow(
          {
            serviceId: service.id,
            specialistId: resourceId ? undefined : input.specialistId!,
            startsAtUtc: startsAtUtc.toISOString()
          },
          { tx, settings: adminScheduleSettings(settings) }
        );
      }
      if (resourceId && input.specialistId) {
        const clash = await tx.appointment.findFirst({
          where: {
            specialistId: input.specialistId,
            deletedAt: null,
            status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
            startsAtUtc: { lt: endsAtUtc },
            endsAtUtc: { gt: startsAtUtc }
          },
          select: { publicNumber: true }
        });
        if (clash)
          throw new ConflictError(`Оператор занят в это время (запись ${clash.publicNumber})`);
      }

      const sourceKey = await channelSourceKey(tx, input.channelId);
      const { client, isNew } = await resolveClient(tx, input, sourceKey);
      const firstAttribution = client.firstAttributionId
        ? await tx.uTMAttribution.findUnique({ where: { id: client.firstAttributionId } })
        : null;
      const attribution = await tx.uTMAttribution.create({
        data: {
          source: sourceKey ?? firstAttribution?.source ?? "phone",
          conversionType: "APPOINTMENT",
          landingPage: "crm"
        }
      });

      const price = specialistService?.customPriceFrom ?? service.priceExact ?? service.priceFrom;
      let promoCodeId: string | null = null;
      let discount = 0;
      if (input.promoCode) {
        const promo = await tx.promoCode.findUnique({
          where: { code: normalizePromoCode(input.promoCode) }
        });
        if (!promo) throw new ValidationError("Промокод не найден");
        const usedCount = await tx.appointment.count({
          where: {
            promoCodeId: promo.id,
            deletedAt: null,
            status: { notIn: ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"] }
          }
        });
        const visits = isNew
          ? 0
          : await tx.appointment.count({
              where: { clientId: client.id, status: { in: ["ARRIVED", "COMPLETED"] } }
            });
        const check = checkPromo(promo, { now: new Date(), usedCount, isNewClient: visits === 0 });
        if (!check.ok) throw new ValidationError(check.reason);
        promoCodeId = promo.id;
        discount = promoDiscount(price ?? 0, promo);
      }
      if (input.discountAmount !== undefined && input.discountAmount !== null)
        discount = input.discountAmount;
      discount = Math.min(discount, price ?? 0);

      // Лазер без выбранного оператора: подставляем единственного свободного.
      const specialistId =
        input.specialistId ??
        (resourceId ? await pickSoleOperator(tx, resourceId, startsAtUtc, endsAtUtc) : null);

      const appointment = await tx.appointment.create({
        data: {
          publicNumber: publicNumber("A"),
          clientId: client.id,
          serviceId: service.id,
          specialistId,
          resourceId: resourceId ?? null,
          leadId: input.leadId ?? null,
          startsAtUtc,
          endsAtUtc,
          clinicTimezone: timezone,
          priceAtBooking: price,
          currency: service.currency,
          source: attribution.source,
          attributionId: attribution.id,
          internalComment: input.internalComment || null,
          status: input.status,
          createdByUserId: userId,
          creationMethod: "ADMIN",
          promoCodeId,
          discountAmount: discount
        }
      });

      await tx.appointmentStatusHistory.create({
        data: {
          appointmentId: appointment.id,
          toStatus: appointment.status,
          changedByUserId: userId,
          reason: "Создано администратором"
        }
      });
      if (input.leadId) await markLeadBooked(tx, input.leadId, client.id, userId);
      await writeAudit({
        tx,
        userId,
        action: "appointment.create.admin",
        entityType: "Appointment",
        entityId: appointment.id,
        description: input.allowOffGrid
          ? "Запись создана в CRM на произвольное время"
          : "Запись создана в CRM"
      });
      return appointment;
    });
  } catch (error) {
    if (isOverlapViolation(error))
      throw new ConflictError("Это время уже занято. Выберите другое.");
    throw error;
  }
}

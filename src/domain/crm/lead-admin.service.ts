import type { LeadStatus, Prisma } from "@prisma/client/index";
import { z } from "zod";
import { writeAudit } from "@/domain/audit/audit.service";
import { publicNumber } from "@/domain/booking/overlap";
import { channelSourceKey } from "@/domain/client/client-admin.service";
import { normalizePhone } from "@/domain/client/phone";
import { localDateTimeToUtc } from "@/lib/date-time";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

/** Обращение без записи: звонок, сообщение или визит, когда клиент ещё не выбрал время. */
export const adminLeadSchema = z
  .object({
    clientId: z.string().min(1).optional(),
    newClient: z
      .object({
        firstName: z.string().trim().min(1, "Укажите имя клиента").max(80),
        lastName: z.string().trim().max(80).optional(),
        phone: z.string().trim().min(5, "Укажите телефон клиента").max(32)
      })
      .optional(),
    serviceId: z.string().min(1).nullable().optional(),
    comment: optionalText(1000),
    preferredContactTime: optionalText(120),
    channelId: z.string().min(1).nullable().optional(),
    assignedUserId: z.string().min(1).nullable().optional(),
    status: z.enum(["NEW", "IN_PROGRESS", "WAITING_FOR_CLIENT"]).default("NEW"),
    /** Когда связаться: дата и время клиники; по ним ставится задача ответственному. */
    nextContactDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal("")),
    nextContactTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .optional()
      .or(z.literal(""))
  })
  .refine((value) => Boolean(value.clientId || value.newClient), {
    message: "Выберите клиента или добавьте нового",
    path: ["clientId"]
  });

export type AdminLeadInput = z.infer<typeof adminLeadSchema>;

type Db = Prisma.TransactionClient;

async function resolveLeadClient(tx: Db, input: AdminLeadInput, source: string) {
  if (input.clientId) {
    const client = await tx.client.findFirst({ where: { id: input.clientId, deletedAt: null } });
    if (!client) throw new NotFoundError("Клиент не найден");
    return client;
  }
  const newClient = input.newClient!;
  const normalizedPhone = normalizePhone(newClient.phone);
  // Тот же телефон — тот же человек: обращение ляжет в существующую карточку.
  const existing = await tx.client.findUnique({ where: { normalizedPhone } });
  if (existing && !existing.deletedAt) return existing;
  if (existing) throw new ValidationError("Клиент с этим телефоном удалён. Восстановите карточку.");
  const attribution = await tx.uTMAttribution.create({
    data: { source, conversionType: "LEAD", landingPage: "crm" }
  });
  return tx.client.create({
    data: {
      firstName: newClient.firstName,
      lastName: newClient.lastName || null,
      phone: newClient.phone,
      normalizedPhone,
      firstAttributionId: attribution.id
    }
  });
}

export async function createAdminLead(input: AdminLeadInput, userId: string, timezone: string) {
  const nextContactAt = input.nextContactDate
    ? localDateTimeToUtc(input.nextContactDate, input.nextContactTime || "10:00", timezone)
    : null;

  return prisma.$transaction(async (tx) => {
    if (input.serviceId) {
      const service = await tx.service.findFirst({
        where: { id: input.serviceId, deletedAt: null }
      });
      if (!service) throw new NotFoundError("Услуга не найдена");
    }
    if (input.assignedUserId) {
      const assignee = await tx.user.findFirst({
        where: { id: input.assignedUserId, status: "ACTIVE", deletedAt: null }
      });
      if (!assignee) throw new NotFoundError("Сотрудник не найден");
    }

    const channelKey = await channelSourceKey(tx, input.channelId);
    const client = await resolveLeadClient(tx, input, channelKey ?? "phone");
    const firstAttribution = client.firstAttributionId
      ? await tx.uTMAttribution.findUnique({ where: { id: client.firstAttributionId } })
      : null;
    const attribution = await tx.uTMAttribution.create({
      data: {
        source: channelKey ?? firstAttribution?.source ?? "phone",
        conversionType: "LEAD",
        landingPage: "crm"
      }
    });

    const status: LeadStatus = input.status;
    const lead = await tx.lead.create({
      data: {
        publicNumber: publicNumber("L"),
        clientId: client.id,
        serviceId: input.serviceId ?? null,
        comment: input.comment || null,
        preferredContactTime: input.preferredContactTime || null,
        source: attribution.source,
        attributionId: attribution.id,
        assignedUserId: input.assignedUserId ?? null,
        nextContactAt,
        status
      }
    });
    await tx.leadStatusHistory.create({
      data: {
        leadId: lead.id,
        toStatus: "NEW",
        changedByUserId: userId,
        reason: "Обращение принято в CRM"
      }
    });
    if (status !== "NEW") {
      await tx.leadStatusHistory.create({
        data: { leadId: lead.id, fromStatus: "NEW", toStatus: status, changedByUserId: userId }
      });
    }
    if (nextContactAt) {
      await tx.task.create({
        data: {
          title: `Связаться по обращению ${lead.publicNumber}`,
          description: input.comment || null,
          clientId: client.id,
          leadId: lead.id,
          assignedUserId: input.assignedUserId ?? userId,
          createdByUserId: userId,
          dueAt: nextContactAt
        }
      });
    }
    await writeAudit({
      tx,
      userId,
      action: "lead.create.admin",
      entityType: "Lead",
      entityId: lead.id,
      description: "Обращение принято в CRM"
    });
    return lead;
  });
}

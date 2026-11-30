import type { Prisma } from "@prisma/client/index";
import { z } from "zod";
import { writeAudit } from "@/domain/audit/audit.service";
import { PAYMENT_METHODS } from "@/domain/finance/money";
import { packageRemaining, packageState } from "@/domain/package/client-package";
import { endOfLocalDay } from "@/domain/finance/period";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";

export const sellPackageSchema = z.object({
  clientId: z.string().min(1, "Выберите клиента"),
  serviceId: z.string().min(1, "Выберите услугу"),
  totalSessions: z.number().int().min(1).max(50),
  price: z.number().int().nonnegative().max(10_000_000),
  expiresOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  comment: z.string().trim().max(500).optional().or(z.literal("")),
  payment: z
    .object({
      method: z.enum(PAYMENT_METHODS),
      amount: z.number().int().positive().max(10_000_000)
    })
    .nullable()
    .optional()
});

export type SellPackageInput = z.infer<typeof sellPackageSchema>;
type Db = Prisma.TransactionClient;

export async function sellPackage(
  tx: Db,
  input: SellPackageInput,
  userId: string,
  timezone: string
) {
  const [client, service] = await Promise.all([
    tx.client.findFirst({ where: { id: input.clientId, deletedAt: null } }),
    tx.service.findFirst({ where: { id: input.serviceId, deletedAt: null } })
  ]);
  if (!client) throw new NotFoundError("Клиент не найден");
  if (!service) throw new NotFoundError("Услуга не найдена");
  const expiresAt = input.expiresOn ? endOfLocalDay(input.expiresOn, timezone) : null;
  if (expiresAt && expiresAt.getTime() < Date.now())
    throw new ValidationError("Срок действия уже прошёл");

  const clientPackage = await tx.clientPackage.create({
    data: {
      clientId: client.id,
      serviceId: service.id,
      title: `${service.name} — ${input.totalSessions} сеанс.`,
      totalSessions: input.totalSessions,
      price: input.price,
      expiresAt,
      comment: input.comment || null,
      createdByUserId: userId
    }
  });
  if (input.payment) {
    await tx.payment.create({
      data: {
        clientId: client.id,
        packageId: clientPackage.id,
        kind: "PAYMENT",
        method: input.payment.method,
        amount: input.payment.amount,
        createdByUserId: userId,
        comment: "Оплата абонемента"
      }
    });
  }
  await writeAudit({
    tx,
    userId,
    action: "package.sell",
    entityType: "ClientPackage",
    entityId: clientPackage.id,
    description: `Продан абонемент: ${clientPackage.title}, ${input.price} ₽`
  });
  return clientPackage;
}

/**
 * Списывает сеанс абонемента за визит. Строка абонемента блокируется FOR UPDATE,
 * поэтому два одновременных списания не превысят число сеансов.
 */
export async function applyPackageToAppointment(
  tx: Db,
  appointmentId: string,
  packageId: string,
  userId: string | null
) {
  const appointment = await tx.appointment.findFirst({
    where: { id: appointmentId, deletedAt: null },
    include: { packageUsage: true }
  });
  if (!appointment) throw new NotFoundError("Запись не найдена");
  if (appointment.packageUsage) throw new ConflictError("Визит уже списан с абонемента");
  if (
    ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC", "NO_SHOW", "RESCHEDULED"].includes(
      appointment.status
    )
  ) {
    throw new ConflictError("Отменённый визит нельзя списать с абонемента");
  }

  await tx.$queryRaw`SELECT id FROM "ClientPackage" WHERE id = ${packageId} FOR UPDATE`;
  const clientPackage = await tx.clientPackage.findUnique({
    where: { id: packageId },
    include: { _count: { select: { usages: true } } }
  });
  if (!clientPackage) throw new NotFoundError("Абонемент не найден");
  if (clientPackage.clientId !== appointment.clientId)
    throw new ConflictError("Абонемент другого клиента");
  if (clientPackage.serviceId !== appointment.serviceId)
    throw new ConflictError("Абонемент на другую услугу");
  const used = clientPackage._count.usages;
  const state = packageState({
    status: clientPackage.status,
    totalSessions: clientPackage.totalSessions,
    usedSessions: used,
    expiresAt: clientPackage.expiresAt,
    now: new Date()
  });
  if (state !== "ACTIVE") throw new ConflictError("Абонемент не активен");

  const usage = await tx.packageUsage.create({
    data: { packageId, appointmentId, createdByUserId: userId }
  });
  if (packageRemaining(clientPackage.totalSessions, used + 1) === 0) {
    await tx.clientPackage.update({ where: { id: packageId }, data: { status: "COMPLETED" } });
  }
  await writeAudit({
    tx,
    userId,
    action: "package.use",
    entityType: "ClientPackage",
    entityId: packageId,
    description: `Списан сеанс за визит ${appointment.publicNumber}: ${used + 1} из ${clientPackage.totalSessions}`
  });
  return usage;
}

export async function revertPackageUsage(tx: Db, appointmentId: string, userId: string) {
  const usage = await tx.packageUsage.findUnique({
    where: { appointmentId },
    include: { package: true }
  });
  if (!usage) throw new NotFoundError("Списания по этому визиту нет");
  await tx.packageUsage.delete({ where: { id: usage.id } });
  if (usage.package.status === "COMPLETED") {
    await tx.clientPackage.update({ where: { id: usage.packageId }, data: { status: "ACTIVE" } });
  }
  await writeAudit({
    tx,
    userId,
    action: "package.use.revert",
    entityType: "ClientPackage",
    entityId: usage.packageId,
    description: "Списание сеанса отменено"
  });
}

/**
 * При завершении визита без оплаты сам списывает сеанс, если у клиента ровно
 * один подходящий активный абонемент на эту услугу. Иначе ничего не делает.
 */
export async function autoUsePackageOnCompletion(
  tx: Db,
  appointmentId: string,
  userId: string | null
) {
  const appointment = await tx.appointment.findUnique({
    where: { id: appointmentId },
    include: { packageUsage: true, payments: { where: { voidedAt: null } } }
  });
  if (!appointment || appointment.packageUsage || appointment.payments.length > 0) return null;
  const candidates = await tx.clientPackage.findMany({
    where: { clientId: appointment.clientId, serviceId: appointment.serviceId, status: "ACTIVE" },
    include: { _count: { select: { usages: true } } }
  });
  const now = new Date();
  const usable = candidates.filter(
    (item) =>
      packageState({
        status: item.status,
        totalSessions: item.totalSessions,
        usedSessions: item._count.usages,
        expiresAt: item.expiresAt,
        now
      }) === "ACTIVE"
  );
  if (usable.length !== 1) return null;
  return applyPackageToAppointment(tx, appointmentId, usable[0]!.id, userId);
}

export const updatePackageSchema = z.object({
  status: z.enum(["ACTIVE", "CANCELLED"]).optional(),
  expiresOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  comment: z.string().trim().max(500).nullable().optional()
});

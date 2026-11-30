import type { Prisma } from "@prisma/client/index";
import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import type { AuthUser } from "@/domain/auth/rbac";
import { localDateTimeToUtc } from "@/lib/date-time";
import { ForbiddenError, NotFoundError } from "@/lib/errors";

export const taskSchema = z.object({
  title: z.string().trim().min(2, "Опишите задачу").max(200),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional()
    .or(z.literal("")),
  assignedUserId: z.string().min(1).nullable().optional(),
  clientId: z.string().min(1).nullable().optional(),
  leadId: z.string().min(1).nullable().optional(),
  appointmentId: z.string().min(1).nullable().optional()
});

export const taskUpdateSchema = z.object({
  status: z.enum(["OPEN", "DONE", "CANCELLED"]).optional(),
  assignedUserId: z.string().min(1).nullable().optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional()
});

type Db = Prisma.TransactionClient;

/** Сотрудник видит и меняет все задачи, если работает с клиентами; иначе — только свои. */
export function canManageAllTasks(user: AuthUser) {
  return user.permissions.includes(permissions.clientsWrite);
}

export async function createTask(
  tx: Db,
  input: z.infer<typeof taskSchema>,
  user: AuthUser,
  timezone: string
) {
  const assignedUserId = canManageAllTasks(user) ? (input.assignedUserId ?? null) : user.id;
  if (
    input.clientId &&
    !(await tx.client.findFirst({ where: { id: input.clientId, deletedAt: null } }))
  ) {
    throw new NotFoundError("Клиент не найден");
  }
  const dueAt = input.dueDate
    ? localDateTimeToUtc(input.dueDate, input.dueTime || "12:00", timezone)
    : null;
  const task = await tx.task.create({
    data: {
      title: input.title,
      description: input.description || null,
      dueAt,
      assignedUserId,
      createdByUserId: user.id,
      clientId: input.clientId ?? null,
      leadId: input.leadId ?? null,
      appointmentId: input.appointmentId ?? null
    }
  });
  await writeAudit({
    tx,
    userId: user.id,
    action: "task.create",
    entityType: "Task",
    entityId: task.id,
    description: `Задача: ${task.title}`
  });
  return task;
}

export async function updateTask(
  tx: Db,
  id: string,
  input: z.infer<typeof taskUpdateSchema>,
  user: AuthUser,
  timezone: string
) {
  const task = await tx.task.findUnique({ where: { id } });
  if (!task) throw new NotFoundError("Задача не найдена");
  if (!canManageAllTasks(user) && task.assignedUserId !== user.id)
    throw new ForbiddenError("Это не ваша задача");
  const updated = await tx.task.update({
    where: { id },
    data: {
      status: input.status,
      assignedUserId: canManageAllTasks(user) ? input.assignedUserId : undefined,
      dueAt:
        input.dueDate === undefined
          ? undefined
          : input.dueDate
            ? localDateTimeToUtc(input.dueDate, input.dueTime || "12:00", timezone)
            : null
    }
  });
  await writeAudit({
    tx,
    userId: user.id,
    action: "task.update",
    entityType: "Task",
    entityId: id,
    description:
      input.status === "DONE" ? `Задача выполнена: ${task.title}` : `Задача изменена: ${task.title}`
  });
  return updated;
}

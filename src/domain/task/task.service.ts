import type { Prisma } from "@prisma/client/index";
import { z } from "zod";
import { permissions } from "@/config/permissions";
import { hasPermission, type AuthUser } from "@/domain/auth/rbac";
import { localDateTimeToUtc } from "@/lib/date-time";
import { NotFoundError, ValidationError } from "@/lib/errors";

/** Время, которое ставится задаче «на день» без конкретного часа. */
export const END_OF_DAY = "23:59";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Некорректная дата");
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/, "Некорректное время");

export const taskFieldsSchema = z.object({
  title: z.string().trim().min(1, "Опишите задачу").max(200),
  description: z.string().trim().max(2000).optional(),
  dueDate: dateSchema.optional().or(z.literal("")),
  dueTime: timeSchema.optional().or(z.literal("")),
  assignedUserId: z.string().min(1).nullable().optional()
});

export const createTaskSchema = taskFieldsSchema.extend({
  clientId: z.string().min(1).nullable().optional(),
  leadId: z.string().min(1).nullable().optional(),
  appointmentId: z.string().min(1).nullable().optional()
});

export const updateTaskSchema = taskFieldsSchema.partial().extend({
  status: z.enum(["OPEN", "DONE", "CANCELLED"]).optional()
});

/** Ставить и править задачи может тот, кто работает с клиентами, заявками или записями. */
export function canManageTasks(user: AuthUser | null): boolean {
  return (
    hasPermission(user, permissions.leadsWrite) ||
    hasPermission(user, permissions.appointmentsWrite) ||
    hasPermission(user, permissions.clientsWrite)
  );
}

/** Срок задачи: дата без времени означает «до конца дня» в часовом поясе клиники. */
export function dueAtFromInput(date: string | undefined, time: string | undefined, timezone: string): Date | null {
  if (!date) {
    if (time) throw new ValidationError("Укажите дату, к которой нужно сделать задачу");
    return null;
  }
  return localDateTimeToUtc(date, time || END_OF_DAY, timezone);
}

/** Связанные сущности задачи: клиент подтягивается из заявки или записи сам. */
export async function resolveTaskLinks(
  tx: Prisma.TransactionClient,
  input: { clientId?: string | null; leadId?: string | null; appointmentId?: string | null }
) {
  let clientId = input.clientId ?? null;
  if (input.leadId) {
    const lead = await tx.lead.findUnique({ where: { id: input.leadId }, select: { clientId: true } });
    if (!lead) throw new NotFoundError("Заявка не найдена");
    clientId ??= lead.clientId;
  }
  if (input.appointmentId) {
    const appointment = await tx.appointment.findFirst({
      where: { id: input.appointmentId, deletedAt: null },
      select: { clientId: true }
    });
    if (!appointment) throw new NotFoundError("Запись не найдена");
    clientId ??= appointment.clientId;
  }
  if (clientId && !input.leadId && !input.appointmentId) {
    const client = await tx.client.findFirst({ where: { id: clientId, deletedAt: null }, select: { id: true } });
    if (!client) throw new NotFoundError("Клиент не найден");
  }
  return { clientId, leadId: input.leadId ?? null, appointmentId: input.appointmentId ?? null };
}

export async function assertAssignee(tx: Prisma.TransactionClient, userId: string) {
  const assignee = await tx.user.findFirst({
    where: { id: userId, status: "ACTIVE", deletedAt: null },
    select: { id: true }
  });
  if (!assignee) throw new ValidationError("Ответственный не найден или отключён");
}

export { createTask, updateTask, taskSchema, taskUpdateSchema, canManageAllTasks } from "./legacy-task.service";

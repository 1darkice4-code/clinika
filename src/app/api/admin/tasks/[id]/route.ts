import { getCurrentUser } from "@/domain/auth/auth.service";
import { writeAudit } from "@/domain/audit/audit.service";
import { assertAssignee, canManageTasks, dueAtFromInput, updateTaskSchema } from "@/domain/task/task.service";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const statusDescriptions = {
  OPEN: "Задача снова открыта",
  DONE: "Задача выполнена",
  CANCELLED: "Задача отменена"
} as const;

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new ForbiddenError();
    const { id } = await context.params;
    const input = updateTaskSchema.parse(await request.json());

    const task = await prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundError("Задача не найдена");

    const manager = canManageTasks(user);
    const editsFields =
      input.title !== undefined ||
      input.description !== undefined ||
      input.dueDate !== undefined ||
      input.dueTime !== undefined ||
      input.assignedUserId !== undefined;
    // Исполнитель может отметить свою задачу выполненной; менять её содержание — только менеджер.
    if (!manager && (editsFields || task.assignedUserId !== user.id)) throw new ForbiddenError();

    const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true } });
    if (!settings) throw new NotFoundError("Настройки клиники не найдены");

    await prisma.$transaction(async (tx) => {
      if (input.assignedUserId && input.assignedUserId !== task.assignedUserId) {
        await assertAssignee(tx, input.assignedUserId);
      }
      await tx.task.update({
        where: { id },
        data: {
          title: input.title,
          description: input.description === undefined ? undefined : input.description || null,
          dueAt:
            input.dueDate === undefined
              ? undefined
              : dueAtFromInput(input.dueDate || undefined, input.dueTime || undefined, settings.timezone),
          assignedUserId: input.assignedUserId,
          status: input.status
        }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: input.status ? "task.status.change" : "task.update",
        entityType: "Task",
        entityId: id,
        description: input.status ? statusDescriptions[input.status] : "Задача изменена"
      });
    });

    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

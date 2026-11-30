import { getCurrentUser } from "@/domain/auth/auth.service";
import { writeAudit } from "@/domain/audit/audit.service";
import {
  assertAssignee,
  canManageTasks,
  createTaskSchema,
  dueAtFromInput,
  resolveTaskLinks
} from "@/domain/task/task.service";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!canManageTasks(user)) throw new ForbiddenError();
    const input = createTaskSchema.parse(await request.json());
    const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true } });
    if (!settings) throw new NotFoundError("Настройки клиники не найдены");

    const task = await prisma.$transaction(async (tx) => {
      const assignedUserId = input.assignedUserId ?? user!.id;
      await assertAssignee(tx, assignedUserId);
      const links = await resolveTaskLinks(tx, input);
      const created = await tx.task.create({
        data: {
          ...links,
          title: input.title,
          description: input.description || null,
          dueAt: dueAtFromInput(input.dueDate || undefined, input.dueTime || undefined, settings.timezone),
          assignedUserId,
          createdByUserId: user!.id
        }
      });
      await writeAudit({
        tx,
        userId: user!.id,
        action: "task.create",
        entityType: "Task",
        entityId: created.id,
        description: "Задача создана"
      });
      return created;
    });

    return jsonOk({ taskId: task.id }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

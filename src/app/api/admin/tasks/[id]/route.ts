import { permissions } from "@/config/permissions";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { taskUpdateSchema, updateTask } from "@/domain/task/task.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.tasksWrite);
    const { id } = await context.params;
    const input = taskUpdateSchema.parse(await request.json());
    const timezone = await clinicTimezone();
    await prisma.$transaction((tx) => updateTask(tx, id, input, user, timezone));
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

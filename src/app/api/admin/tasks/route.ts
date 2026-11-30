import { permissions } from "@/config/permissions";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { createTask, taskSchema } from "@/domain/task/task.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.tasksWrite);
    const input = taskSchema.parse(await request.json());
    const timezone = await clinicTimezone();
    const task = await prisma.$transaction((tx) => createTask(tx, input, user, timezone));
    return jsonOk({ task: { id: task.id } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

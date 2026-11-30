import { getCurrentUser } from "@/domain/auth/auth.service";
import { canManageTasks } from "@/domain/task/task.service";
import { ForbiddenError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** Сотрудники, которым можно поручить задачу. */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!canManageTasks(user)) throw new ForbiddenError();
    const users = await prisma.user.findMany({
      where: { status: "ACTIVE", deletedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true }
    });
    return jsonOk({ users, currentUserId: user!.id });
  } catch (error) {
    return jsonError(error);
  }
}

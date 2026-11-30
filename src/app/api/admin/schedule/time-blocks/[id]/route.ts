import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { writeAudit } from "@/domain/audit/audit.service";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** Снимает закрытие времени у специалиста или аппарата. */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.scheduleWrite);
    const { id } = await context.params;

    await prisma.$transaction(async (tx) => {
      const specialistBlock = await tx.timeBlock.deleteMany({ where: { id } });
      const resourceBlock = specialistBlock.count === 0 ? await tx.resourceTimeBlock.deleteMany({ where: { id } }) : null;
      if (specialistBlock.count === 0 && !resourceBlock?.count) throw new NotFoundError("Закрытое время не найдено");
      await writeAudit({
        tx,
        userId: user?.id,
        action: "schedule.time_block.delete",
        entityType: specialistBlock.count > 0 ? "TimeBlock" : "ResourceTimeBlock",
        entityId: id,
        description: "Закрытое время снова открыто для записи"
      });
    });

    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

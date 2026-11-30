import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { endOfLocalDay } from "@/domain/finance/period";
import { updatePackageSchema } from "@/domain/package/package.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.financeWrite);
    const { id } = await context.params;
    const input = updatePackageSchema.parse(await request.json());
    const timezone = await clinicTimezone();
    await prisma.$transaction(async (tx) => {
      const clientPackage = await tx.clientPackage.findUnique({
        where: { id },
        include: { _count: { select: { usages: true } } }
      });
      if (!clientPackage) throw new NotFoundError("Абонемент не найден");
      const reactivatedStatus =
        input.status === "ACTIVE" && clientPackage._count.usages >= clientPackage.totalSessions
          ? "COMPLETED"
          : input.status;
      await tx.clientPackage.update({
        where: { id },
        data: {
          status: reactivatedStatus,
          expiresAt:
            input.expiresOn === undefined
              ? undefined
              : input.expiresOn
                ? endOfLocalDay(input.expiresOn, timezone)
                : null,
          comment: input.comment === undefined ? undefined : input.comment || null
        }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: "package.update",
        entityType: "ClientPackage",
        entityId: id,
        description: input.status === "CANCELLED" ? "Абонемент отменён" : "Абонемент изменён"
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

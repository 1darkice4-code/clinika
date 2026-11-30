import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { endOfLocalDay } from "@/domain/finance/period";
import { movementDelta, stockMovementSchema } from "@/domain/inventory/inventory.schemas";
import { stockLevel } from "@/domain/inventory/stock";
import { requireUser } from "@/lib/admin-route";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.inventoryWrite);
    const input = stockMovementSchema.parse(await request.json());
    const timezone = await clinicTimezone();
    const delta = movementDelta(input.reason, input.quantity);
    const movement = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "InventoryItem" WHERE id = ${input.itemId} FOR UPDATE`;
      const item = await tx.inventoryItem.findUnique({
        where: { id: input.itemId },
        include: { movements: { select: { delta: true } } }
      });
      if (!item) throw new NotFoundError("Позиция не найдена");
      if (
        input.appointmentId &&
        !(await tx.appointment.findUnique({ where: { id: input.appointmentId } }))
      ) {
        throw new NotFoundError("Запись не найдена");
      }
      const level = stockLevel(item.movements);
      if (delta < 0 && level + delta < 0) {
        throw new ConflictError(`На складе только ${level} ${item.unit} — столько списать нельзя`);
      }
      const created = await tx.stockMovement.create({
        data: {
          itemId: item.id,
          delta,
          reason: input.reason,
          unitCost: input.reason === "PURCHASE" ? (input.unitCost ?? null) : null,
          expiresAt:
            input.reason === "PURCHASE" && input.expiresOn
              ? endOfLocalDay(input.expiresOn, timezone)
              : null,
          appointmentId: input.appointmentId ?? null,
          comment: input.comment || null,
          createdByUserId: user.id
        }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: "inventory.movement",
        entityType: "InventoryItem",
        entityId: item.id,
        description: `${item.name}: ${delta > 0 ? "+" : ""}${delta} ${item.unit}`
      });
      return created;
    });
    return jsonOk({ movement: { id: movement.id } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { inventoryItemSchema } from "@/domain/inventory/inventory.schemas";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.inventoryWrite);
    const { id } = await context.params;
    const input = inventoryItemSchema.partial().parse(await request.json());
    await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({ where: { id } });
      if (!item) throw new NotFoundError("Позиция не найдена");
      await tx.inventoryItem.update({
        where: { id },
        data: { ...input, sku: input.sku === undefined ? undefined : input.sku || null }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: "inventory.item.update",
        entityType: "InventoryItem",
        entityId: id,
        description: `Позиция склада изменена: ${item.name}`
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

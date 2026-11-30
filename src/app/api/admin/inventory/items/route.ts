import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { inventoryItemSchema } from "@/domain/inventory/inventory.schemas";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.inventoryWrite);
    const input = inventoryItemSchema.parse(await request.json());
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.inventoryItem.create({ data: { ...input, sku: input.sku || null } });
      await writeAudit({
        tx,
        userId: user.id,
        action: "inventory.item.create",
        entityType: "InventoryItem",
        entityId: created.id,
        description: `Позиция склада: ${created.name}`
      });
      return created;
    });
    return jsonOk({ item: { id: item.id } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

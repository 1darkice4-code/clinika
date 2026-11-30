import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** Отвязать чат бота от клиента: идентификатор чата удаляется, сообщения больше не уходят. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; linkId: string }> }
) {
  try {
    const user = await requireUser(permissions.clientsWrite);
    const { id, linkId } = await context.params;
    await prisma.$transaction(async (tx) => {
      const link = await tx.clientMessenger.findFirst({ where: { id: linkId, clientId: id } });
      if (!link) throw new NotFoundError("Связь с ботом не найдена");
      await tx.clientMessenger.delete({ where: { id: link.id } });
      await writeAudit({
        tx,
        userId: user.id,
        action: "client.messenger.unlink",
        entityType: "Client",
        entityId: id,
        description: `Чат бота (${link.platform}) отвязан`
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

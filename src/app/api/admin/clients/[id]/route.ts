import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { writeAudit } from "@/domain/audit/audit.service";
import { clientFormSchema, clientFormToData, rethrowDuplicatePhone } from "@/domain/client/client-admin";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.clientsWrite);
    const { id } = await context.params;
    const data = clientFormToData(clientFormSchema.parse(await request.json()));

    const existing = await prisma.client.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("Клиент не найден");

    await prisma
      .$transaction(async (tx) => {
        await tx.client.update({ where: { id }, data });
        await writeAudit({
          tx,
          userId: user?.id,
          action: "client.update",
          entityType: "Client",
          entityId: id,
          description: "Данные клиента изменены"
        });
      })
      .catch(rethrowDuplicatePhone);

    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

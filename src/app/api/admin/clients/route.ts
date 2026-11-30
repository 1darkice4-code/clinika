import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { writeAudit } from "@/domain/audit/audit.service";
import { clientFormSchema, clientFormToData, rethrowDuplicatePhone } from "@/domain/client/client-admin";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.clientsWrite);
    const data = clientFormToData(clientFormSchema.parse(await request.json()));

    const client = await prisma
      .$transaction(async (tx) => {
        // Удалённую ранее карточку с тем же телефоном возвращаем, а не плодим дубль.
        const archived = await tx.client.findFirst({
          where: { normalizedPhone: data.normalizedPhone, deletedAt: { not: null } }
        });
        const saved = archived
          ? await tx.client.update({ where: { id: archived.id }, data: { ...data, deletedAt: null } })
          : await tx.client.create({ data });
        await writeAudit({
          tx,
          userId: user?.id,
          action: "client.create.admin",
          entityType: "Client",
          entityId: saved.id,
          description: "Клиент создан администратором"
        });
        return saved;
      })
      .catch(rethrowDuplicatePhone);

    return jsonOk({ clientId: client.id }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

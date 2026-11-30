import { nanoid } from "nanoid";
import { z } from "zod";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { writeAudit } from "@/domain/audit/audit.service";
import { ADMIN_SOURCE, newClientSchema, resolveClient } from "@/domain/booking/admin-booking.service";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z
  .object({
    clientId: z.string().min(1).optional(),
    newClient: newClientSchema.optional(),
    serviceId: z.string().min(1).optional(),
    comment: z.string().trim().max(1000).optional()
  })
  .refine((value) => Boolean(value.clientId) !== Boolean(value.newClient), {
    message: "Укажите клиента"
  });

/** Заявка, заведённая сотрудником вручную (звонок, сообщение, визит). */
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.leadsWrite);
    const input = schema.parse(await request.json());

    const lead = await prisma.$transaction(async (tx) => {
      if (input.serviceId) {
        const service = await tx.service.findFirst({ where: { id: input.serviceId, deletedAt: null } });
        if (!service) throw new NotFoundError("Услуга не найдена");
      }
      const client = await resolveClient(tx, input);
      const created = await tx.lead.create({
        data: {
          publicNumber: `L-${nanoid(8).toUpperCase()}`,
          clientId: client.id,
          serviceId: input.serviceId ?? null,
          comment: input.comment || null,
          source: ADMIN_SOURCE,
          assignedUserId: user!.id
        }
      });
      await tx.leadStatusHistory.create({
        data: { leadId: created.id, toStatus: "NEW", changedByUserId: user!.id, reason: "Создано администратором" }
      });
      await writeAudit({
        tx,
        userId: user!.id,
        action: "lead.create.admin",
        entityType: "Lead",
        entityId: created.id,
        description: "Заявка создана администратором"
      });
      return created;
    });

    return jsonOk({ leadId: lead.id, publicNumber: lead.publicNumber }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

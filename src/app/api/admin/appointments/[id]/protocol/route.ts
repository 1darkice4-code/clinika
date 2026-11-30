import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { canAccessSpecialistScopedResource } from "@/domain/auth/rbac";
import { protocolSchema } from "@/domain/inventory/inventory.schemas";
import { requireUser } from "@/lib/admin-route";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/**
 * Протокол процедуры: владелец и администратор (ведут все записи) — по любому визиту,
 * специалист — только по своим.
 */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.protocolsWrite);
    const { id } = await context.params;
    const input = protocolSchema.parse(await request.json());
    await prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findFirst({ where: { id, deletedAt: null } });
      if (!appointment) throw new NotFoundError("Запись не найдена");
      if (!canAccessSpecialistScopedResource(user, appointment.specialistId ?? "")) {
        throw new ForbiddenError("Протокол заполняет специалист, который провёл процедуру");
      }
      const data = {
        phototype: input.phototype ?? null,
        zones: input.zones || null,
        parametersJson: input.parameters,
        skinReaction: input.skinReaction || null,
        notes: input.notes || null,
        updatedByUserId: user.id
      };
      const protocol = await tx.procedureProtocol.upsert({
        where: { appointmentId: id },
        update: data,
        create: {
          ...data,
          appointmentId: id,
          clientId: appointment.clientId,
          createdByUserId: user.id
        }
      });
      // Без персональных и медицинских деталей в аудите — только факт изменения.
      await writeAudit({
        tx,
        userId: user.id,
        action: "protocol.save",
        entityType: "ProcedureProtocol",
        entityId: protocol.id,
        description: `Протокол визита ${appointment.publicNumber} сохранён`
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

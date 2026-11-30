import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({ isActive: z.boolean() });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.marketingWrite);
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    await prisma.$transaction(async (tx) => {
      const promo = await tx.promoCode.findUnique({ where: { id } });
      if (!promo) throw new NotFoundError("Промокод не найден");
      await tx.promoCode.update({ where: { id }, data: { isActive: input.isActive } });
      await writeAudit({
        tx,
        userId: user.id,
        action: "promo.update",
        entityType: "PromoCode",
        entityId: id,
        description: `Промокод ${promo.code} ${input.isActive ? "включён" : "выключен"}`
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

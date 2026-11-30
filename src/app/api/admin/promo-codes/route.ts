import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { endOfLocalDay } from "@/domain/finance/period";
import { promoCodeSchema } from "@/domain/marketing/marketing.schemas";
import { requireUser } from "@/lib/admin-route";
import { localDateTimeToUtc } from "@/lib/date-time";
import { ConflictError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.marketingWrite);
    const input = promoCodeSchema.parse(await request.json());
    const timezone = await clinicTimezone();
    const existing = await prisma.promoCode.findUnique({ where: { code: input.code } });
    if (existing) throw new ConflictError("Такой промокод уже есть");
    const promo = await prisma.$transaction(async (tx) => {
      const created = await tx.promoCode.create({
        data: {
          code: input.code,
          description: input.description || null,
          discountType: input.discountType,
          discountValue: input.discountValue,
          validFrom: input.validFrom
            ? localDateTimeToUtc(input.validFrom, "00:00", timezone)
            : null,
          validTo: input.validTo ? endOfLocalDay(input.validTo, timezone) : null,
          maxUses: input.maxUses ?? null,
          onlyNewClients: input.onlyNewClients,
          isActive: input.isActive
        }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: "promo.create",
        entityType: "PromoCode",
        entityId: created.id,
        description: `Промокод ${created.code} создан`
      });
      return created;
    });
    return jsonOk({ promo: { id: promo.id } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

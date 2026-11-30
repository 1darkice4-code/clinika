import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const link = z
  .string()
  .trim()
  .url("Укажите полную ссылку, начиная с https://")
  .max(500)
  .optional()
  .or(z.literal(""));
const schema = z.object({ yandex: link, twoGis: link, prodoctorov: link });

export async function PATCH(request: Request) {
  try {
    const user = await requireUser(permissions.settingsWrite);
    const input = schema.parse(await request.json());
    await prisma.$transaction(async (tx) => {
      const settings = await tx.clinicSettings.findFirst();
      if (!settings) throw new NotFoundError("Настройки клиники не найдены");
      await tx.clinicSettings.update({
        where: { id: settings.id },
        data: {
          reviewLinksJson: {
            yandex: input.yandex || null,
            twoGis: input.twoGis || null,
            prodoctorov: input.prodoctorov || null
          }
        }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: "settings.review-links",
        entityType: "ClinicSettings",
        entityId: settings.id,
        description: "Ссылки для отзывов обновлены"
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const text = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
const schema = z.object({
  ogrn: z
    .string()
    .trim()
    .regex(/^(\d{13}|\d{15})$/, "ОГРН — 13 цифр, ОГРНИП — 15 цифр")
    .optional()
    .or(z.literal("")),
  medicalLicense: text(600),
  signatoryName: text(160),
  signatoryPosition: text(160),
  signatoryBasis: text(200)
});

/** Реквизиты, которые подставляются в договор и согласия при печати. */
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
          ogrn: input.ogrn || null,
          medicalLicense: input.medicalLicense || null,
          signatoryName: input.signatoryName || null,
          signatoryPosition: input.signatoryPosition || null,
          signatoryBasis: input.signatoryBasis || null
        }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: "settings.legal-details",
        entityType: "ClinicSettings",
        entityId: settings.id,
        description: "Реквизиты для договоров обновлены"
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  botRemindersEnabled: z.boolean(),
  botReviewRequestsEnabled: z.boolean(),
  botCourseInvitesEnabled: z.boolean()
});

/** Включение автосообщений клиентам через бота. */
export async function PATCH(request: Request) {
  try {
    const user = await requireUser(permissions.settingsWrite);
    const input = schema.parse(await request.json());
    await prisma.$transaction(async (tx) => {
      const settings = await tx.clinicSettings.findFirst();
      if (!settings) throw new NotFoundError("Настройки клиники не найдены");
      await tx.clinicSettings.update({ where: { id: settings.id }, data: input });
      const on = (value: boolean) => (value ? "вкл" : "выкл");
      await writeAudit({
        tx,
        userId: user.id,
        action: "settings.bot-messages",
        entityType: "ClinicSettings",
        entityId: settings.id,
        description: `Автосообщения: напоминания ${on(input.botRemindersEnabled)}, отзывы ${on(input.botReviewRequestsEnabled)}, курс ${on(input.botCourseInvitesEnabled)}`
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

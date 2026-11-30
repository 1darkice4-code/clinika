import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  ownerReportChatId: z
    .string()
    .trim()
    .regex(/^-?\d{5,20}$/, "Chat ID — число из Telegram, например 123456789")
    .optional()
    .or(z.literal("")),
  ownerDailyReportEnabled: z.boolean(),
  ownerWeeklyReportEnabled: z.boolean()
});

/** Отчёт владельцу: только владелец — в отчёте прибыль. */
export async function PATCH(request: Request) {
  try {
    const user = await requireUser(permissions.financeReports);
    const input = schema.parse(await request.json());
    await prisma.$transaction(async (tx) => {
      const settings = await tx.clinicSettings.findFirst();
      if (!settings) throw new NotFoundError("Настройки клиники не найдены");
      const enabling = input.ownerDailyReportEnabled || input.ownerWeeklyReportEnabled;
      if (enabling && !input.ownerReportChatId)
        throw new ValidationError("Укажите Chat ID владельца");
      if (enabling && !settings.telegramBotTokenEncrypted) {
        throw new ValidationError("Сначала укажите токен Telegram-бота в разделе уведомлений выше");
      }
      await tx.clinicSettings.update({
        where: { id: settings.id },
        data: {
          ownerReportChatId: input.ownerReportChatId || null,
          ownerDailyReportEnabled: input.ownerDailyReportEnabled,
          ownerWeeklyReportEnabled: input.ownerWeeklyReportEnabled
        }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: "settings.owner-report",
        entityType: "ClinicSettings",
        entityId: settings.id,
        description: `Отчёт владельцу: ежедневный ${input.ownerDailyReportEnabled ? "вкл" : "выкл"}, еженедельный ${input.ownerWeeklyReportEnabled ? "вкл" : "выкл"}`
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

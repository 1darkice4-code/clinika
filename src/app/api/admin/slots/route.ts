import { z } from "zod";
import { permissions } from "@/config/permissions";
import { adminScheduleSettings } from "@/domain/booking/admin-booking.service";
import { getSlotGrid } from "@/domain/schedule/schedule.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  serviceId: z.string().min(1),
  specialistId: z.string().min(1).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

/** Сетка окон для записи из CRM: можно на сегодня, занятые окна возвращаются с available=false. */
export async function GET(request: Request) {
  try {
    await requireUser(permissions.appointmentsWrite);
    const params = Object.fromEntries(new URL(request.url).searchParams.entries());
    const input = schema.parse(params);
    const settings = await prisma.clinicSettings.findFirst();
    if (!settings) throw new NotFoundError("Настройки клиники не найдены");
    const service = await prisma.service.findFirst({
      where: { id: input.serviceId, deletedAt: null }
    });
    if (!service) throw new NotFoundError("Услуга не найдена");

    const { timezone, slots } = await getSlotGrid(
      {
        serviceId: input.serviceId,
        specialistId: service.requiresResourceId ? undefined : input.specialistId,
        dateFrom: input.date,
        dateTo: input.date
      },
      { settings: adminScheduleSettings(settings) }
    );
    const time = new Intl.DateTimeFormat("ru-RU", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit"
    });
    return jsonOk({
      slots: slots.map((slot) => ({
        time: time.format(slot.startsAtUtc),
        endTime: time.format(slot.endsAtUtc),
        available: slot.available
      }))
    });
  } catch (error) {
    return jsonError(error);
  }
}

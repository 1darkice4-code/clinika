import { bookedMinutes, scheduledMinutes, utilization } from "@/domain/analytics/utilization";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/domain/booking/overlap";
import { dayRange } from "@/domain/finance/period";
import { addDaysToDateKey } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

/** Загрузка лазерного аппарата на 7 дней начиная с `fromDay`: записанные часы к рабочим. */
export async function loadLaserLoad(timezone: string, fromDay: string) {
  const dateKeys = Array.from({ length: 7 }, (_, index) => addDaysToDateKey(fromDay, index));
  const from = dayRange(dateKeys[0]!, timezone).startUtc;
  const to = dayRange(dateKeys[6]!, timezone).endUtc;
  const resource = await prisma.resource.findFirst({
    where: { isActive: true, deletedAt: null },
    orderBy: { sortOrder: "asc" },
    include: {
      workSchedules: { where: { isActive: true } },
      appointments: {
        where: {
          deletedAt: null,
          status: { in: [...ACTIVE_APPOINTMENT_STATUSES, "COMPLETED"] },
          startsAtUtc: { lt: to },
          endsAtUtc: { gt: from }
        },
        select: { startsAtUtc: true, endsAtUtc: true }
      }
    }
  });
  if (!resource) return null;
  const scheduled = scheduledMinutes(
    resource.workSchedules.map((schedule) => ({
      weekday: schedule.weekday,
      startsAtLocalTime: schedule.startsAtLocalTime,
      endsAtLocalTime: schedule.endsAtLocalTime,
      breaks: Array.isArray(schedule.breaksJson)
        ? (schedule.breaksJson as { startsAtLocalTime: string; endsAtLocalTime: string }[])
        : []
    })),
    dateKeys
  );
  const booked = bookedMinutes(resource.appointments, from, to);
  return {
    name: resource.name,
    load: utilization(booked, scheduled),
    bookedHours: Math.round(booked / 60),
    scheduledHours: Math.round(scheduled / 60)
  };
}

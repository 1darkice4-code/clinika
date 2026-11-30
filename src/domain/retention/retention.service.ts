import { ACTIVE_APPOINTMENT_STATUSES } from "@/domain/booking/overlap";
import { dayRange } from "@/domain/finance/period";
import { dueCourseVisits, lapsedClients, upcomingBirthdays } from "@/domain/retention/retention";
import { addDaysToDateKey, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;

const clientSelect = {
  id: true,
  firstName: true,
  lastName: true,
  phone: true,
  marketingConsentAt: true
} as const;

export async function loadRetention(timezone: string, now = new Date()) {
  const today = formatDateInTimezone(now, timezone);
  const remindUntil = dayRange(addDaysToDateKey(today, 1), timezone).endUtc;

  const [upcoming, completedRecent, scheduled, toReview, birthdayClients, lastVisits] =
    await Promise.all([
      prisma.appointment.findMany({
        where: {
          deletedAt: null,
          status: { in: ["PENDING_CONFIRMATION", "CONFIRMED"] },
          reminderSentAt: null,
          startsAtUtc: { gte: now, lt: remindUntil }
        },
        orderBy: { startsAtUtc: "asc" },
        include: { client: { select: clientSelect }, service: { select: { name: true } } }
      }),
      prisma.appointment.findMany({
        where: {
          deletedAt: null,
          status: "COMPLETED",
          startsAtUtc: { gte: new Date(now.getTime() - 365 * DAY_MS) },
          service: { repeatIntervalDays: { not: null } }
        },
        select: {
          clientId: true,
          serviceId: true,
          startsAtUtc: true,
          service: { select: { name: true, repeatIntervalDays: true } }
        }
      }),
      prisma.appointment.findMany({
        where: {
          deletedAt: null,
          status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
          startsAtUtc: { gte: now }
        },
        select: { clientId: true, serviceId: true }
      }),
      prisma.appointment.findMany({
        where: {
          deletedAt: null,
          status: "COMPLETED",
          reviewRequestedAt: null,
          startsAtUtc: { gte: new Date(now.getTime() - 14 * DAY_MS) }
        },
        orderBy: { startsAtUtc: "desc" },
        include: { client: { select: clientSelect }, service: { select: { name: true } } }
      }),
      prisma.client.findMany({
        where: { deletedAt: null, birthDate: { not: null } },
        select: { ...clientSelect, birthDate: true }
      }),
      prisma.appointment.groupBy({
        by: ["clientId"],
        where: { deletedAt: null, status: "COMPLETED" },
        _max: { startsAtUtc: true }
      })
    ]);

  const courseDue = dueCourseVisits({
    completed: completedRecent.map((item) => ({
      clientId: item.clientId,
      serviceId: item.serviceId,
      serviceName: item.service.name,
      startsAtUtc: item.startsAtUtc,
      repeatIntervalDays: item.service.repeatIntervalDays
    })),
    scheduled,
    now
  });

  const birthdays = upcomingBirthdays(birthdayClients, today, 14);
  const scheduledClientIds = new Set(scheduled.map((item) => item.clientId));
  const lapsed = lapsedClients({
    lastVisits: lastVisits
      .filter((item) => item._max.startsAtUtc)
      .map((item) => ({ clientId: item.clientId, lastVisitAt: item._max.startsAtUtc! })),
    scheduledClientIds,
    now,
    afterDays: 90
  });

  const neededIds = [
    ...new Set([...courseDue.map((item) => item.clientId), ...lapsed.map((item) => item.clientId)])
  ];
  const clients = await prisma.client.findMany({
    where: { id: { in: neededIds }, deletedAt: null },
    select: clientSelect
  });
  const clientById = new Map(clients.map((client) => [client.id, client]));
  const birthdayById = new Map(birthdayClients.map((client) => [client.id, client]));

  // Один запрос отзыва на клиента — по последнему визиту.
  const seen = new Set<string>();
  const reviewQueue = toReview.filter((item) =>
    seen.has(item.clientId) ? false : (seen.add(item.clientId), true)
  );

  return {
    reminders: upcoming,
    courseDue: courseDue.flatMap((item) => {
      const client = clientById.get(item.clientId);
      return client ? [{ ...item, client }] : [];
    }),
    reviewQueue,
    birthdays: birthdays.flatMap((item) => {
      const client = birthdayById.get(item.clientId);
      return client ? [{ ...item, client }] : [];
    }),
    lapsed: lapsed.flatMap((item) => {
      const client = clientById.get(item.clientId);
      return client ? [{ ...item, client }] : [];
    })
  };
}

import { monthRange } from "@/domain/finance/period";
import { visitValue } from "@/domain/payroll/payroll";
import { prisma } from "@/lib/prisma";

export type BreakdownRow = { name: string; count: number; value: number };

/** Сгруппировать визиты: количество и сумма, по убыванию суммы (при равенстве — количества). */
export function breakdown<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  valueOf: (item: T) => number
): BreakdownRow[] {
  const rows = new Map<string, BreakdownRow>();
  for (const item of items) {
    const name = keyOf(item);
    const row = rows.get(name) ?? { name, count: 0, value: 0 };
    row.count += 1;
    row.value += valueOf(item);
    rows.set(name, row);
  }
  return [...rows.values()].sort(
    (a, b) => b.value - a.value || b.count - a.count || a.name.localeCompare(b.name)
  );
}

/** Доля в процентах или `null`, если делить не на что. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** Показатели месяца: воронка, неявки и отмены, оказанные визиты по услугам и исполнителям. */
export async function loadMonthReport(month: string, timezone: string) {
  const { startUtc, endUtc } = monthRange(month, timezone);
  const inMonth = { gte: startUtc, lt: endUtc };
  const [leads, bookedLeads, appointmentsCreated, scheduled, completed, sources] =
    await Promise.all([
      prisma.lead.count({ where: { createdAt: inMonth } }),
      prisma.lead.count({
        where: { createdAt: inMonth, OR: [{ status: "BOOKED" }, { appointments: { some: {} } }] }
      }),
      prisma.appointment.count({ where: { deletedAt: null, createdAt: inMonth } }),
      prisma.appointment.groupBy({
        by: ["status"],
        where: { deletedAt: null, startsAtUtc: inMonth },
        _count: true
      }),
      prisma.appointment.findMany({
        where: { deletedAt: null, status: "COMPLETED", startsAtUtc: inMonth },
        select: {
          priceAtBooking: true,
          discountAmount: true,
          service: { select: { name: true, category: { select: { name: true } } } },
          specialist: { select: { firstName: true, lastName: true } },
          resource: { select: { name: true } },
          packageUsage: { select: { package: { select: { price: true, totalSessions: true } } } }
        }
      }),
      prisma.uTMAttribution.groupBy({
        by: ["source"],
        where: { createdAt: inMonth },
        _count: true,
        orderBy: { _count: { source: "desc" } },
        take: 10
      })
    ]);

  const count = (statuses: string[]) =>
    scheduled
      .filter((row) => statuses.includes(row.status))
      .reduce((sum, row) => sum + row._count, 0);
  const total = scheduled.reduce((sum, row) => sum + row._count, 0);
  const done = count(["COMPLETED"]);
  const noShows = count(["NO_SHOW"]);
  const cancelled = count(["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"]);
  const value = (visit: (typeof completed)[number]) =>
    visitValue({
      priceAtBooking: visit.priceAtBooking,
      discountAmount: visit.discountAmount,
      package: visit.packageUsage?.package ?? null
    });

  return {
    funnel: { leads, bookedLeads, appointmentsCreated, scheduled: total, completed: done },
    rates: {
      leadToBooking: percent(bookedLeads, leads),
      noShow: percent(noShows, done + noShows),
      cancellation: percent(cancelled, total)
    },
    noShows,
    cancelled,
    byService: breakdown(completed, (visit) => visit.service.name, value),
    byCategory: breakdown(
      completed,
      (visit) => visit.service.category?.name ?? "Без направления",
      value
    ),
    bySpecialist: breakdown(
      completed,
      (visit) =>
        visit.specialist
          ? `${visit.specialist.firstName} ${visit.specialist.lastName}`.trim()
          : visit.resource
            ? `${visit.resource.name} (оператор не назначен)`
            : "Не назначен",
      value
    ),
    revenue: completed.reduce((sum, visit) => sum + value(visit), 0),
    sources: sources.map((item) => ({ name: item.source ?? "direct", count: item._count }))
  };
}

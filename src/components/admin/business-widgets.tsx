import { Bell, CalendarHeart, Gauge, MessageSquareHeart, TrendingUp, Wallet } from "lucide-react";
import { permissions } from "@/config/permissions";
import { StatCard } from "@/components/admin/stat-card";
import { bookedMinutes, scheduledMinutes, utilization } from "@/domain/analytics/utilization";
import { hasPermission, type AuthUser } from "@/domain/auth/rbac";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/domain/booking/overlap";
import { formatRub, netPaid } from "@/domain/finance/money";
import { dayRange, monthKeyOf, monthRange } from "@/domain/finance/period";
import { loadRetention } from "@/domain/retention/retention.service";
import { addDaysToDateKey, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

async function laserLoad(timezone: string, today: string) {
  const dateKeys = Array.from({ length: 7 }, (_, index) => addDaysToDateKey(today, index));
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

/** Второй ряд показателей на главной: деньги, загрузка аппарата и кому написать сегодня. */
export async function BusinessWidgets({ user, timezone }: { user: AuthUser; timezone: string }) {
  const canFinance = hasPermission(user, permissions.financeRead);
  const canReports = hasPermission(user, permissions.financeReports);
  const canRetention =
    hasPermission(user, permissions.clientsRead) &&
    hasPermission(user, permissions.appointmentsWrite);
  const canLoad = hasPermission(user, permissions.appointmentsWrite);
  if (!canFinance && !canRetention && !canLoad) return null;

  const now = new Date();
  const today = formatDateInTimezone(now, timezone);
  const todayRange = dayRange(today, timezone);
  const month = monthRange(monthKeyOf(now, timezone), timezone);

  const [todayPayments, monthPayments, load, retention] = await Promise.all([
    canFinance
      ? prisma.payment.findMany({
          where: { paidAt: { gte: todayRange.startUtc, lt: todayRange.endUtc } }
        })
      : Promise.resolve([]),
    canReports
      ? prisma.payment.findMany({ where: { paidAt: { gte: month.startUtc, lt: month.endUtc } } })
      : Promise.resolve([]),
    canLoad ? laserLoad(timezone, today) : Promise.resolve(null),
    canRetention ? loadRetention(timezone, now) : Promise.resolve(null)
  ]);

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {canFinance && (
        <>
          <StatCard
            label="Выручка сегодня"
            value={formatRub(netPaid(todayPayments))}
            hint="оплаты за день"
            icon={Wallet}
            tone="success"
            href="/admin/finance"
          />
          {canReports && (
            <StatCard
              label="Выручка за месяц"
              value={formatRub(netPaid(monthPayments))}
              hint="финансы и прибыль"
              icon={TrendingUp}
              tone="success"
              href="/admin/finance"
            />
          )}
        </>
      )}
      {load && (
        <StatCard
          label={`Загрузка: ${load.name}`}
          value={load.load === null ? "—" : `${Math.round(load.load * 100)}%`}
          hint={`7 дней: занято ${load.bookedHours} из ${load.scheduledHours} ч`}
          icon={Gauge}
          tone={load.load !== null && load.load < 0.4 ? "warning" : "primary"}
          href="/admin/calendar"
        />
      )}
      {retention && (
        <>
          <StatCard
            label="Напомнить о визите"
            value={retention.reminders.length}
            hint="сегодня и завтра"
            icon={Bell}
            tone={retention.reminders.length > 0 ? "warning" : "default"}
            href="/admin/retention"
          />
          <StatCard
            label="Пора на сеанс"
            value={retention.courseDue.length}
            hint="продолжить курс"
            icon={CalendarHeart}
            tone={retention.courseDue.length > 0 ? "primary" : "default"}
            href="/admin/retention"
          />
          <StatCard
            label="Попросить отзыв"
            value={retention.reviewQueue.length}
            hint="визиты за 2 недели"
            icon={MessageSquareHeart}
            href="/admin/retention"
          />
        </>
      )}
    </div>
  );
}

import { BusinessWidgets } from "@/components/admin/business-widgets";
import Link from "next/link";
import {
  AlarmClock,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  ClipboardList,
  ListChecks,
  type LucideIcon
} from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { EmptyState } from "@/components/admin/empty-state";
import { NewAppointmentButton } from "@/components/admin/new-appointment-button";
import { NewTaskButton } from "@/components/admin/new-task-button";
import { PageHeader } from "@/components/admin/page-header";
import { ScheduleRow, type ScheduleRowData } from "@/components/admin/schedule-row";
import { TaskItem } from "@/components/admin/task-item";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { performerLabel } from "@/domain/appointment/appointment-labels";
import { OPEN_LEAD_STATUSES } from "@/domain/crm/lead-flow";
import { leadStatusLabels } from "@/domain/crm/status-labels";
import { canManageTasks } from "@/domain/task/task.service";
import { toTaskView, taskViewInclude } from "@/domain/task/task-view";
import { localDateTimeToUtc } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import { addDaysKey, clinicTodayKey } from "@/lib/week";

const UNRESOLVED_STATUSES = ["PENDING_CONFIRMATION", "CONFIRMED", "ARRIVED"] as const;
const HIDDEN_STATUSES = ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC", "RESCHEDULED"] as const;

type Attention = { label: string; hint: string; count: number; href: string; icon: LucideIcon };

function formatLongDay(key: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(new Date(`${key}T12:00:00.000Z`));
}

function sinceLabel(date: Date, now: Date) {
  const minutes = Math.max(0, Math.round((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  return `${Math.round(hours / 24)} дн назад`;
}

export default async function AdminDashboardPage({
  searchParams
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, permissions.dashboardRead)) return <AccessDenied />;

  const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true, clinicName: true } });
  const timezone = settings?.timezone ?? "Asia/Chita";
  const now = new Date();
  const todayKey = clinicTodayKey(timezone);
  const showTomorrow = (await searchParams).day === "tomorrow";
  const dayKey = showTomorrow ? addDaysKey(todayKey, 1) : todayKey;
  const dayStart = localDateTimeToUtc(dayKey, "00:00", timezone);
  const dayEnd = localDateTimeToUtc(addDaysKey(dayKey, 1), "00:00", timezone);
  const todayStart = localDateTimeToUtc(todayKey, "00:00", timezone);
  const weekEnd = localDateTimeToUtc(addDaysKey(todayKey, 8), "00:00", timezone);

  const canReadLeads = hasPermission(user, permissions.leadsRead);
  const canReadAppointments = hasPermission(user, permissions.appointmentsRead);
  const canWriteAppointments = hasPermission(user, permissions.appointmentsWrite);
  const manager = canManageTasks(user);
  // Специалист без права записи видит только свои приёмы.
  const scope: Prisma.AppointmentWhereInput = canWriteAppointments
    ? {}
    : { specialistId: user.specialistId ?? "__none__" };

  const [newLeads, pendingConfirmation, unresolved, overdueTasks, schedule, otherDayCount, myTasks, openLeads] =
    await Promise.all([
      canReadLeads ? prisma.lead.count({ where: { status: "NEW" } }) : 0,
      canWriteAppointments
        ? prisma.appointment.count({
            where: { deletedAt: null, status: "PENDING_CONFIRMATION", startsAtUtc: { gte: now, lt: weekEnd } }
          })
        : 0,
      canWriteAppointments
        ? prisma.appointment.count({
            where: { deletedAt: null, status: { in: [...UNRESOLVED_STATUSES] }, endsAtUtc: { lt: now } }
          })
        : 0,
      prisma.task.count({ where: { assignedUserId: user.id, status: "OPEN", dueAt: { lt: now } } }),
      canReadAppointments
        ? prisma.appointment.findMany({
            where: {
              ...scope,
              deletedAt: null,
              startsAtUtc: { gte: dayStart, lt: dayEnd },
              status: { notIn: [...HIDDEN_STATUSES] }
            },
            orderBy: { startsAtUtc: "asc" },
            include: { client: true, service: true, specialist: true, resource: true }
          })
        : [],
      canReadAppointments
        ? prisma.appointment.count({
            where: {
              ...scope,
              deletedAt: null,
              status: { notIn: [...HIDDEN_STATUSES] },
              startsAtUtc: showTomorrow
                ? { gte: todayStart, lt: dayStart }
                : { gte: dayEnd, lt: localDateTimeToUtc(addDaysKey(todayKey, 2), "00:00", timezone) }
            }
          })
        : 0,
      prisma.task.findMany({
        where: { assignedUserId: user.id, status: "OPEN" },
        orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
        take: 8,
        include: taskViewInclude
      }),
      canReadLeads
        ? prisma.lead.findMany({
            where: { status: { in: OPEN_LEAD_STATUSES } },
            orderBy: { createdAt: "asc" },
            take: 6,
            include: { client: true, service: true }
          })
        : []
    ]);

  const attention: Attention[] = [
    ...(canReadLeads
      ? [{ label: "Новые заявки", hint: "ещё никто не связался", count: newLeads, href: "/admin/leads?group=new", icon: ClipboardList }]
      : []),
    ...(canWriteAppointments
      ? [
          {
            label: "Ждут подтверждения",
            hint: "записи на ближайшую неделю",
            count: pendingConfirmation,
            href: "/admin/appointments?status=PENDING_CONFIRMATION",
            icon: CalendarCheck
          },
          {
            label: "Без отметки итога",
            hint: "прошедшие визиты: пришёл или нет",
            count: unresolved,
            href: "/admin/appointments?period=all&status=UNRESOLVED",
            icon: AlarmClock
          }
        ]
      : []),
    { label: "Просроченные задачи", hint: "ваши задачи", count: overdueTasks, href: "/admin/tasks", icon: ListChecks }
  ];
  const urgent = attention.filter((item) => item.count > 0);

  const rows: ScheduleRowData[] = schedule.map((appointment) => ({
    id: appointment.id,
    time: new Intl.DateTimeFormat("ru-RU", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(
      appointment.startsAtUtc
    ),
    clientName: `${appointment.client.firstName} ${appointment.client.lastName ?? ""}`.trim(),
    phone: appointment.client.phone,
    service: appointment.service.name,
    performer: performerLabel(appointment),
    status: appointment.status,
    comment: appointment.clientComment,
    past: appointment.endsAtUtc < now
  }));
  const dayTabs = [
    { key: "today", label: "Сегодня", href: "/admin" },
    { key: "tomorrow", label: "Завтра", href: "/admin?day=tomorrow" }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={settings?.clinicName ?? "Клиника"}
        title="Рабочий день"
        description={<span className="first-letter:uppercase">{formatLongDay(todayKey)}</span>}
        actions={
          <>
            <NewTaskButton />
            <NewAppointmentButton>
              <CalendarPlus className="h-4 w-4" />
              Новая запись
            </NewAppointmentButton>
          </>
        }
      />

      <section aria-label="Требует внимания">
        {urgent.length === 0 ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            {canWriteAppointments
              ? "Всё обработано: новых заявок, неподтверждённых записей и просроченных задач нет."
              : "Просроченных задач нет."}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {urgent.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="group flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 transition hover:border-amber-300 hover:shadow-sm dark:border-amber-500/30 dark:bg-amber-500/10"
              >
                <item.icon className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-amber-900 dark:text-amber-200">
                    {item.label}: {item.count}
                  </span>
                  <span className="block truncate text-xs text-amber-800/80 dark:text-amber-300/80">{item.hint}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-amber-700 transition group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {canReadAppointments && (
          <Card>
            <CardHeader className="items-center">
              <div className="flex items-center gap-3">
                <CardTitle>{canWriteAppointments ? "Расписание" : "Мои приёмы"}</CardTitle>
                <div className="inline-flex rounded-md border bg-card p-0.5">
                  {dayTabs.map((tab) => (
                    <Link
                      key={tab.key}
                      href={tab.href}
                      className={cn(
                        "rounded px-2.5 py-1 text-xs font-medium",
                        (tab.key === "tomorrow") === showTomorrow
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {tab.label}
                    </Link>
                  ))}
                </div>
              </div>
              <Link
                href={`/admin/calendar?date=${dayKey}`}
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                <CalendarDays className="h-4 w-4" />
                В календаре
              </Link>
            </CardHeader>
            <CardContent className="py-1">
              {rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {showTomorrow ? "На завтра записей нет." : "На сегодня записей нет."}
                </p>
              ) : (
                <div className="divide-y">
                  {rows.map((row) => (
                    <ScheduleRow key={row.id} row={row} />
                  ))}
                </div>
              )}
            </CardContent>
            <div className="border-t px-5 py-3 text-sm text-muted-foreground">
              {showTomorrow ? "Сегодня" : "Завтра"} записей: {otherDayCount}.{" "}
              <Link href={showTomorrow ? "/admin" : "/admin?day=tomorrow"} className="font-medium text-primary hover:underline">
                Показать
              </Link>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 content-start gap-6">
          <Card>
            <CardHeader className="items-center">
              <CardTitle>Мои задачи</CardTitle>
              <Link href="/admin/tasks" className="text-sm font-medium text-primary hover:underline">
                Все задачи
              </Link>
            </CardHeader>
            <CardContent className="py-1">
              {myTasks.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">
                  Открытых задач нет.{manager ? " Поставьте задачу из карточки клиента, заявки или записи." : ""}
                </p>
              ) : (
                <div className="divide-y">
                  {myTasks.map((task) => (
                    <TaskItem
                      key={task.id}
                      task={toTaskView(task, timezone, now)}
                      showAssignee={false}
                      canComplete
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {canReadLeads && (
            <Card>
              <CardHeader className="items-center">
                <CardTitle>Заявки в работе</CardTitle>
                <Link href="/admin/leads" className="text-sm font-medium text-primary hover:underline">
                  Все заявки
                </Link>
              </CardHeader>
              <CardContent className="py-1">
                {openLeads.length === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">Необработанных заявок нет.</p>
                ) : (
                  <div className="divide-y">
                    {openLeads.map((lead) => {
                      const name = `${lead.client.firstName} ${lead.client.lastName ?? ""}`.trim();
                      return (
                        <div key={lead.id} className="flex items-center gap-3 py-3">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm">
                              <Link href={`/admin/clients/${lead.clientId}`} className="font-medium hover:underline">
                                {name}
                              </Link>{" "}
                              <a
                                href={`tel:${lead.client.phone.replace(/[^\d+]/g, "")}`}
                                className="whitespace-nowrap text-muted-foreground hover:text-foreground"
                              >
                                {lead.client.phone}
                              </a>
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {leadStatusLabels[lead.status]} · {sinceLabel(lead.createdAt, now)}
                              {lead.service ? ` · ${lead.service.name}` : ""}
                            </p>
                          </div>
                          <NewAppointmentButton
                            size="sm"
                            variant="secondary"
                            prefill={{
                              client: { id: lead.clientId, name, phone: lead.client.phone },
                              leadId: lead.id,
                              serviceId: lead.serviceId ?? undefined,
                              specialistId: lead.preferredSpecialistId ?? undefined
                            }}
                          >
                            Записать
                          </NewAppointmentButton>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {!canReadAppointments && !canReadLeads && myTasks.length === 0 && (
        <EmptyState icon={ListChecks} title="Задач нет" description="Здесь появятся задачи, которые вам поручат." />
      )}
    <BusinessWidgets user={user!} timezone={timezone} />
</div>
  );
}

import Link from "next/link";
import { CalendarClock, Plus } from "lucide-react";
import type { AppointmentStatus, Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { DataTable, type Column } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters } from "@/components/admin/list-filters";
import { NewAppointmentButton } from "@/components/admin/new-appointment-button";
import { OpenAppointmentButton } from "@/components/admin/open-appointment-button";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can } from "@/domain/auth/rbac";
import { performerLabel } from "@/domain/appointment/appointment-labels";
import { sourceLabel } from "@/domain/crm/source-labels";
import { appointmentStatusClasses, appointmentStatusLabels } from "@/domain/crm/status-labels";
import { LASER_COMBO } from "@/domain/service/laser-combo";
import { localDateTimeToUtc } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";
import { addDaysKey, clinicTodayKey } from "@/lib/week";

const PAGE_SIZE = 50;

const periods = [
  { value: "upcoming", label: "Предстоящие" },
  { value: "today", label: "Сегодня" },
  { value: "tomorrow", label: "Завтра" },
  { value: "week", label: "7 дней" },
  { value: "past", label: "Прошедшие" },
  { value: "all", label: "Все" }
];

type AppointmentRow = Prisma.AppointmentGetPayload<{
  include: { client: true; service: true; specialist: true; resource: true };
}>;

function searchWhere(query: string): Prisma.AppointmentWhereInput {
  if (!query) return {};
  const digits = query.replace(/\D/g, "");
  const phoneDigits = digits.length > 1 && /^[78]/.test(digits) ? digits.slice(1) : digits;
  return {
    OR: [
      { publicNumber: { contains: query, mode: "insensitive" } },
      { client: { firstName: { contains: query, mode: "insensitive" } } },
      { client: { lastName: { contains: query, mode: "insensitive" } } },
      ...(phoneDigits.length >= 3 ? [{ client: { normalizedPhone: { contains: phoneDigits } } }] : [])
    ]
  };
}

export default async function AppointmentsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, permissions.appointmentsRead)) return <AccessDenied />;
  const canWrite = Boolean(user?.permissions.includes(permissions.appointmentsWrite));
  const specialistScoped = Boolean(user?.roles.includes("SPECIALIST")) && !canWrite;

  const params = await searchParams;
  const pilot = params.campaign === LASER_COMBO.campaign;
  const page = Math.max(1, Number(params.page) || 1);
  const query = (params.q ?? "").trim();
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;
  const period = periods.some((item) => item.value === params.period) ? params.period! : "upcoming";
  // UNRESOLVED — прошедшие визиты, у которых не отмечен итог (пришёл/не пришёл/оказана).
  const status =
    params.status === "UNRESOLVED" || (params.status && params.status in appointmentStatusLabels)
      ? (params.status as AppointmentStatus | "UNRESOLVED")
      : undefined;
  const performer = specialistScoped ? undefined : params.performer;

  const [settings, specialists, resources] = await Promise.all([
    prisma.clinicSettings.findFirst({ select: { timezone: true } }),
    specialistScoped
      ? Promise.resolve([])
      : prisma.specialist.findMany({
          where: { deletedAt: null },
          orderBy: [{ sortOrder: "asc" }, { lastName: "asc" }],
          select: { id: true, firstName: true, lastName: true }
        }),
    specialistScoped
      ? Promise.resolve([])
      : prisma.resource.findMany({ where: { deletedAt: null }, select: { id: true, name: true } })
  ]);
  const timezone = settings?.timezone ?? "Asia/Chita";
  const today = clinicTodayKey(timezone);
  const dayStart = (key: string) => localDateTimeToUtc(key, "00:00", timezone);

  // Конкретная дата важнее вкладки периода.
  let range: Prisma.DateTimeFilter | undefined;
  let ascending = true;
  if (date) range = { gte: dayStart(date), lt: dayStart(addDaysKey(date, 1)) };
  else if (period === "today") range = { gte: dayStart(today), lt: dayStart(addDaysKey(today, 1)) };
  else if (period === "tomorrow") range = { gte: dayStart(addDaysKey(today, 1)), lt: dayStart(addDaysKey(today, 2)) };
  else if (period === "week") range = { gte: dayStart(today), lt: dayStart(addDaysKey(today, 7)) };
  else if (period === "upcoming") range = { gte: dayStart(today) };
  else if (period === "past") {
    range = { lt: dayStart(today) };
    ascending = false;
  } else ascending = false;

  const where: Prisma.AppointmentWhereInput = {
    deletedAt: null,
    ...(range ? { startsAtUtc: range } : {}),
    ...(status === "UNRESOLVED"
      ? { status: { in: ["PENDING_CONFIRMATION", "CONFIRMED", "ARRIVED"] }, endsAtUtc: { lt: new Date() } }
      : status
        ? { status }
        : {}),
    ...(performer?.startsWith("s:") ? { specialistId: performer.slice(2) } : {}),
    ...(performer?.startsWith("r:") ? { resourceId: performer.slice(2) } : {}),
    ...(pilot ? { service: { slug: LASER_COMBO.slug }, attribution: { utmCampaign: params.campaign } } : {}),
    ...(specialistScoped ? { specialistId: user?.specialistId ?? "__none__" } : {}),
    ...searchWhere(query)
  };

  const [appointments, total, served] = await Promise.all([
    prisma.appointment.findMany({
      where,
      orderBy: { startsAtUtc: ascending ? "asc" : "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { client: true, service: true, specialist: true, resource: true }
    }),
    prisma.appointment.count({ where }),
    pilot
      ? prisma.appointment.count({ where: { ...where, status: { in: ["ARRIVED", "COMPLETED"] } } })
      : null
  ]);

  const dayFormat = new Intl.DateTimeFormat("ru-RU", {
    timeZone: timezone,
    weekday: "short",
    day: "numeric",
    month: "short"
  });
  const yearFormat = new Intl.DateTimeFormat("ru-RU", { timeZone: timezone, year: "numeric" });
  const timeFormat = new Intl.DateTimeFormat("ru-RU", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
  const thisYear = yearFormat.format(new Date());

  const columns: Column<AppointmentRow>[] = [
    {
      key: "time",
      header: "Когда",
      className: "whitespace-nowrap",
      cell: (appointment) => {
        const year = yearFormat.format(appointment.startsAtUtc);
        return (
          <OpenAppointmentButton appointmentId={appointment.id} className="group">
            <span className="block text-base font-semibold tabular-nums group-hover:underline">
              {timeFormat.format(appointment.startsAtUtc)}
            </span>
            <span className="block text-xs text-muted-foreground">
              {dayFormat.format(appointment.startsAtUtc)}
              {year !== thisYear ? ` ${year}` : ""}
            </span>
          </OpenAppointmentButton>
        );
      }
    },
    {
      key: "client",
      header: "Клиент",
      cell: (appointment) => (
        <span>
          <span className="block font-medium">
            {`${appointment.client.firstName} ${appointment.client.lastName ?? ""}`.trim()}
          </span>
          <span className="block whitespace-nowrap text-xs text-muted-foreground">{appointment.client.phone}</span>
        </span>
      )
    },
    {
      key: "service",
      header: "Услуга и исполнитель",
      className: "max-w-sm",
      cell: (appointment) => (
        <span>
          <span className="block">{appointment.service.name}</span>
          <span className="block text-xs text-muted-foreground">{performerLabel(appointment)}</span>
        </span>
      )
    },
    {
      key: "status",
      header: "Статус",
      cell: (appointment) => (
        <Badge className={appointmentStatusClasses[appointment.status]}>
          {appointmentStatusLabels[appointment.status]}
        </Badge>
      )
    },
    {
      key: "source",
      header: "Источник",
      className: "max-w-40 break-words text-muted-foreground",
      cell: (appointment) => sourceLabel(appointment.source)
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (appointment) => (
        <OpenAppointmentButton
          appointmentId={appointment.id}
          className="rounded-md border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted"
        >
          {canWrite ? "Открыть" : "Подробнее"}
        </OpenAppointmentButton>
      )
    }
  ];

  const filterValues = {
    period: date || period === "upcoming" ? undefined : period,
    date,
    status,
    performer,
    q: query || undefined,
    campaign: pilot ? params.campaign : undefined
  };
  const filtered = Boolean(date || status || performer || query);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={CalendarClock}
        title="Записи"
        description={`Найдено: ${total}. Откройте запись, чтобы подтвердить визит, перенести или отменить.`}
        actions={
          <NewAppointmentButton>
            <Plus className="h-4 w-4" />
            Новая запись
          </NewAppointmentButton>
        }
      />
      <ListFilters
        basePath="/admin/appointments"
        values={filterValues}
        tabs={date ? undefined : { name: "period", options: periods }}
        fields={[
          { kind: "search", name: "q", placeholder: "Имя, телефон или номер записи" },
          { kind: "date", name: "date", label: "Конкретная дата" },
          {
            kind: "select",
            name: "status",
            label: "Все статусы",
            options: [
              { value: "UNRESOLVED", label: "Без отметки итога" },
              ...Object.entries(appointmentStatusLabels).map(([value, label]) => ({ value, label }))
            ]
          },
          ...(specialistScoped
            ? []
            : [
                {
                  kind: "select" as const,
                  name: "performer",
                  label: "Все исполнители",
                  options: [
                    ...specialists.map((item) => ({
                      value: `s:${item.id}`,
                      label: `${item.firstName} ${item.lastName}`
                    })),
                    ...resources.map((item) => ({ value: `r:${item.id}`, label: item.name }))
                  ]
                }
              ])
        ]}
      />
      <p className="text-sm text-muted-foreground">
        {pilot && served !== null && (
          <>Только записи по комплексу из рекламной кампании: всего {total}, пришли на визит — {served}. </>
        )}
        <Link
          href={pilot ? "/admin/appointments" : `/admin/appointments?period=all&campaign=${LASER_COMBO.campaign}`}
          className="font-medium text-primary hover:underline"
        >
          {pilot ? "Показать все записи" : "Записи по комплексу из рекламной кампании"}
        </Link>
      </p>
      {appointments.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={filtered ? "Ничего не найдено" : "Записей нет"}
          description={filtered ? "Измените фильтры или сбросьте их." : "На выбранный период записей нет."}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={appointments}
            getRowKey={(appointment) => appointment.id}
            minWidth={900}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            basePath="/admin/appointments"
            params={filterValues}
          />
        </>
      )}
    </div>
  );
}

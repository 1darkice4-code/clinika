import { BarChart3, CalendarCheck, ClipboardList, Coins, UserPlus, UserX } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { AccessDenied } from "@/components/admin/access-denied";
import { DataTable, type Column } from "@/components/admin/data-table";
import { ListFilters } from "@/components/admin/list-filters";
import { PageHeader } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { can } from "@/domain/auth/rbac";
import { sourceLabel } from "@/domain/crm/source-labels";
import { localDateTimeToUtc } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";
import { addDaysKey, clinicTodayKey } from "@/lib/week";

const periods = [
  { value: "30", label: "30 дней" },
  { value: "7", label: "7 дней" },
  { value: "90", label: "90 дней" },
  { value: "365", label: "Год" }
];

const CANCELLED = ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"] as const;

type SourceRow = { source: string; leads: number; bookings: number };
type ServiceRow = { id: string; name: string; bookings: number; completedSum: number };
type SpecialistRow = { id: string; name: string; completed: number; noShows: number; sum: number };

const money = (value: number) => `${value.toLocaleString("ru-RU")} ₽`;
const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await getCurrentUser();
  if (!can(user, permissions.analyticsRead)) return <AccessDenied />;

  const requested = (await searchParams).period;
  const period = periods.find((item) => item.value === requested) ?? periods[0];
  const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true } });
  const timezone = settings?.timezone ?? "Asia/Chita";
  const today = clinicTodayKey(timezone);
  const from = localDateTimeToUtc(addDaysKey(today, -(Number(period.value) - 1)), "00:00", timezone);
  const now = new Date();
  const created = { gte: from, lte: now };
  // Визиты считаем по дате приёма, и только уже наступившие.
  const visitsWhere: Prisma.AppointmentWhereInput = { deletedAt: null, startsAtUtc: { gte: from, lte: now } };

  const [
    leads,
    convertedLeads,
    bookings,
    newClients,
    visitStatuses,
    revenue,
    leadSources,
    bookingSources,
    serviceStats,
    serviceRevenue,
    specialistStats
  ] = await Promise.all([
    prisma.lead.count({ where: { createdAt: created } }),
    prisma.lead.count({
      where: { createdAt: created, OR: [{ status: "BOOKED" }, { appointments: { some: { deletedAt: null } } }] }
    }),
    prisma.appointment.count({ where: { deletedAt: null, createdAt: created } }),
    prisma.client.count({ where: { deletedAt: null, createdAt: created } }),
    prisma.appointment.groupBy({ by: ["status"], where: visitsWhere, _count: true }),
    prisma.appointment.aggregate({ where: { ...visitsWhere, status: "COMPLETED" }, _sum: { priceAtBooking: true } }),
    prisma.lead.groupBy({ by: ["source"], where: { createdAt: created }, _count: true }),
    prisma.appointment.groupBy({ by: ["source"], where: { deletedAt: null, createdAt: created }, _count: true }),
    prisma.appointment.groupBy({
      by: ["serviceId"],
      where: { deletedAt: null, createdAt: created, status: { notIn: [...CANCELLED] } },
      _count: true,
      orderBy: { _count: { serviceId: "desc" } },
      take: 10
    }),
    prisma.appointment.groupBy({
      by: ["serviceId"],
      where: { ...visitsWhere, status: "COMPLETED" },
      _sum: { priceAtBooking: true }
    }),
    prisma.appointment.groupBy({
      by: ["specialistId", "status"],
      where: { ...visitsWhere, specialistId: { not: null }, status: { in: ["COMPLETED", "NO_SHOW"] } },
      _count: true,
      _sum: { priceAtBooking: true }
    })
  ]);

  const statusCount = (status: string) => visitStatuses.find((item) => item.status === status)?._count ?? 0;
  const completed = statusCount("COMPLETED");
  const noShows = statusCount("NO_SHOW");
  const arrived = statusCount("ARRIVED");

  // Источники: заявки и записи по одному и тому же названию источника.
  const sources = new Map<string, SourceRow>();
  for (const item of leadSources) {
    const key = sourceLabel(item.source);
    const row = sources.get(key) ?? { source: key, leads: 0, bookings: 0 };
    row.leads += item._count;
    sources.set(key, row);
  }
  for (const item of bookingSources) {
    const key = sourceLabel(item.source);
    const row = sources.get(key) ?? { source: key, leads: 0, bookings: 0 };
    row.bookings += item._count;
    sources.set(key, row);
  }
  const sourceRows = [...sources.values()].sort((a, b) => b.bookings + b.leads - (a.bookings + a.leads));

  const ids = {
    services: serviceStats.map((item) => item.serviceId),
    specialists: [...new Set(specialistStats.map((item) => item.specialistId!))]
  };
  const [serviceNames, specialistNames] = await Promise.all([
    prisma.service.findMany({ where: { id: { in: ids.services } }, select: { id: true, name: true } }),
    prisma.specialist.findMany({ where: { id: { in: ids.specialists } }, select: { id: true, firstName: true, lastName: true } })
  ]);

  const serviceRows: ServiceRow[] = serviceStats.map((item) => ({
    id: item.serviceId,
    name: serviceNames.find((service) => service.id === item.serviceId)?.name ?? "—",
    bookings: item._count,
    completedSum: serviceRevenue.find((row) => row.serviceId === item.serviceId)?._sum.priceAtBooking ?? 0
  }));

  const specialistRows: SpecialistRow[] = ids.specialists
    .map((id) => {
      const rows = specialistStats.filter((item) => item.specialistId === id);
      const done = rows.find((item) => item.status === "COMPLETED");
      const specialist = specialistNames.find((item) => item.id === id);
      return {
        id,
        name: specialist ? `${specialist.firstName} ${specialist.lastName}` : "—",
        completed: done?._count ?? 0,
        noShows: rows.find((item) => item.status === "NO_SHOW")?._count ?? 0,
        sum: done?._sum.priceAtBooking ?? 0
      };
    })
    .sort((a, b) => b.sum - a.sum);

  const sourceColumns: Column<SourceRow>[] = [
    { key: "source", header: "Источник", className: "font-medium", cell: (row) => row.source },
    { key: "leads", header: "Заявки", align: "right", className: "tabular-nums", cell: (row) => row.leads },
    { key: "bookings", header: "Записи", align: "right", className: "tabular-nums", cell: (row) => row.bookings }
  ];
  const serviceColumns: Column<ServiceRow>[] = [
    { key: "name", header: "Услуга", cell: (row) => row.name },
    { key: "bookings", header: "Записей", align: "right", className: "tabular-nums", cell: (row) => row.bookings },
    {
      key: "sum",
      header: "Оказано на",
      align: "right",
      className: "whitespace-nowrap tabular-nums",
      cell: (row) => (row.completedSum ? money(row.completedSum) : "—")
    }
  ];
  const specialistColumns: Column<SpecialistRow>[] = [
    { key: "name", header: "Специалист", cell: (row) => row.name },
    { key: "completed", header: "Оказано", align: "right", className: "tabular-nums", cell: (row) => row.completed },
    { key: "noShows", header: "Неявки", align: "right", className: "tabular-nums", cell: (row) => row.noShows },
    {
      key: "sum",
      header: "Сумма",
      align: "right",
      className: "whitespace-nowrap tabular-nums",
      cell: (row) => (row.sum ? money(row.sum) : "—")
    }
  ];

  const empty = (text: string) => <p className="px-5 py-4 text-sm text-muted-foreground">{text}</p>;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={BarChart3}
        title="Аналитика"
        description="Заявки и записи считаются по дате создания, визиты и деньги — по дате приёма. Суммы — по цене услуги на момент записи."
      />
      <ListFilters
        basePath="/admin/analytics"
        values={{ period: period.value === periods[0].value ? undefined : period.value }}
        tabs={{ name: "period", options: periods }}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Новые записи"
          value={bookings}
          hint="созданы на сайте, в ботах и в CRM"
          icon={CalendarCheck}
          tone="primary"
          href="/admin/appointments?period=all"
        />
        <StatCard
          label="Оказано услуг"
          value={completed}
          hint={arrived > 0 ? `ещё ${arrived} пришли, но не отмечены «оказана»` : "визиты с отметкой «оказана»"}
          icon={CalendarCheck}
          tone="success"
        />
        <StatCard
          label="Сумма оказанных услуг"
          value={money(revenue._sum.priceAtBooking ?? 0)}
          hint="по прайсу, без учёта скидок"
          icon={Coins}
        />
        <StatCard
          label="Заявки"
          value={leads}
          hint={`дошли до записи: ${percent(convertedLeads, leads)}`}
          icon={ClipboardList}
          href="/admin/leads?group=all"
        />
        <StatCard
          label="Неявки"
          value={noShows}
          hint={
            completed + arrived + noShows > 0
              ? `${percent(noShows, completed + arrived + noShows)} от наступивших визитов`
              : "наступивших визитов пока нет"
          }
          icon={UserX}
          tone={noShows > 0 ? "warning" : "default"}
        />
        <StatCard label="Новые клиенты" value={newClients} hint="впервые появились в базе" icon={UserPlus} href="/admin/clients" />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Откуда приходят</CardTitle>
          </CardHeader>
          {sourceRows.length === 0 ? (
            empty("За этот период обращений не было.")
          ) : (
            <div className="p-3">
              <DataTable columns={sourceColumns} rows={sourceRows} getRowKey={(row) => row.source} minWidth={360} />
            </div>
          )}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Специалисты</CardTitle>
          </CardHeader>
          {specialistRows.length === 0 ? (
            empty("Оказанных услуг и неявок за этот период нет.")
          ) : (
            <div className="p-3">
              <DataTable columns={specialistColumns} rows={specialistRows} getRowKey={(row) => row.id} minWidth={420} />
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Популярные услуги</CardTitle>
        </CardHeader>
        {serviceRows.length === 0 ? (
          empty("За этот период записей не было.")
        ) : (
          <div className="p-3">
            <DataTable columns={serviceColumns} rows={serviceRows} getRowKey={(row) => row.id} minWidth={480} />
          </div>
        )}
      </Card>
    </div>
  );
}

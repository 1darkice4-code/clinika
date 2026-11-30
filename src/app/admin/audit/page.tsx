import Link from "next/link";
import { ScrollText } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { AccessDenied } from "@/components/admin/access-denied";
import { DataTable, type Column } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters } from "@/components/admin/list-filters";
import { OpenAppointmentButton } from "@/components/admin/open-appointment-button";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { auditActionLabel, auditEntityLabels, humanizeAuditDescription } from "@/domain/audit/audit-labels";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { can } from "@/domain/auth/rbac";
import { formatClinicDateTime } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 50;

const views = [
  { value: "changes", label: "Изменения" },
  { value: "logins", label: "Входы в CRM" },
  { value: "all", label: "Всё" }
];

type AuditRow = Prisma.AuditLogGetPayload<{ include: { user: { select: { name: true } } } }>;

function objectLink(log: AuditRow) {
  if (!log.entityId) return null;
  if (log.entityType === "Appointment") {
    return (
      <OpenAppointmentButton appointmentId={log.entityId} className="text-primary hover:underline">
        открыть запись
      </OpenAppointmentButton>
    );
  }
  if (log.entityType === "Client") {
    return (
      <Link href={`/admin/clients/${log.entityId}`} className="text-primary hover:underline">
        открыть клиента
      </Link>
    );
  }
  return null;
}

export default async function AuditPage({
  searchParams
}: {
  searchParams: Promise<{ view?: string; user?: string; entity?: string; page?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, permissions.auditRead)) return <AccessDenied />;

  const params = await searchParams;
  const view = views.some((item) => item.value === params.view) ? params.view! : "changes";
  const page = Math.max(1, Number(params.page) || 1);

  const where: Prisma.AuditLogWhereInput = {
    ...(view === "changes" ? { NOT: { action: { startsWith: "auth." } } } : {}),
    ...(view === "logins" ? { action: { startsWith: "auth." } } : {}),
    ...(params.user === "system" ? { userId: null } : params.user ? { userId: params.user } : {}),
    ...(params.entity ? { entityType: params.entity } : {})
  };

  const [logs, total, users, entityTypes, settings] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE
    }),
    prisma.auditLog.count({ where }),
    prisma.user.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true } }),
    prisma.clinicSettings.findFirst({ select: { timezone: true } })
  ]);
  const timezone = settings?.timezone ?? "Asia/Chita";

  const columns: Column<AuditRow>[] = [
    {
      key: "date",
      header: "Когда",
      className: "whitespace-nowrap tabular-nums text-muted-foreground",
      cell: (log) => formatClinicDateTime(log.createdAt, timezone)
    },
    {
      key: "user",
      header: "Кто",
      cell: (log) => log.user?.name ?? <span className="text-muted-foreground">Сайт или бот</span>
    },
    { key: "action", header: "Что", className: "font-medium", cell: (log) => auditActionLabel(log.action) },
    {
      key: "description",
      header: "Подробности",
      cell: (log) => (
        <span>
          {humanizeAuditDescription(log.description)}
          {objectLink(log) && <span className="ml-2 text-xs">{objectLink(log)}</span>}
        </span>
      )
    }
  ];

  const filterValues = {
    view: view === "changes" ? undefined : view,
    user: params.user,
    entity: params.entity
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ScrollText}
        title="Журнал действий"
        description="Кто и что менял в CRM. Записи журнала нельзя изменить или удалить."
      />
      <ListFilters
        basePath="/admin/audit"
        values={filterValues}
        tabs={{ name: "view", options: views }}
        fields={[
          {
            kind: "select",
            name: "user",
            label: "Все сотрудники",
            options: [
              ...users.map((item) => ({ value: item.id, label: item.name })),
              { value: "system", label: "Сайт или бот" }
            ]
          },
          {
            kind: "select",
            name: "entity",
            label: "Все разделы",
            options: entityTypes
              .map((item) => ({ value: item.entityType, label: auditEntityLabels[item.entityType] ?? item.entityType }))
              .sort((a, b) => a.label.localeCompare(b.label, "ru"))
          }
        ]}
      />
      {logs.length === 0 ? (
        <EmptyState icon={ScrollText} title="Записей нет" description="По выбранным фильтрам ничего не найдено." />
      ) : (
        <>
          <DataTable columns={columns} rows={logs} getRowKey={(log) => log.id} minWidth={860} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/admin/audit" params={filterValues} />
        </>
      )}
    </div>
  );
}

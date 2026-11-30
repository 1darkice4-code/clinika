import Link from "next/link";
import { CalendarPlus, ClipboardList, MessageSquarePlus } from "lucide-react";
import type { LeadStatus, Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { LeadStatusControl } from "@/components/admin/lead-status-control";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters, type FilterField } from "@/components/admin/list-filters";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { leadFilterWhere, type LeadFilters } from "@/domain/crm/list-filters";
import { dateKeyParam, firstParam, oneOf, pageParam, type SearchParamValue } from "@/lib/search-params";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Pagination } from "@/components/admin/pagination";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { leadStatusClasses, leadStatusLabels } from "@/domain/crm/status-labels";
import { formatClinicDateTime } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 50;

type LeadRow = Awaited<ReturnType<typeof loadLeads>>["leads"][number];

async function loadLeads(page: number, where: Prisma.LeadWhereInput) {
  const [leads, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { client: true, service: true, preferredSpecialist: true, assignedUser: true }
    }),
    prisma.lead.count({ where })
  ]);
  return { leads, total };
}

const leadStatuses = Object.keys(leadStatusLabels) as LeadStatus[];

export default async function LeadsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.leadsRead);
  const canWrite = Boolean(user?.permissions.includes(permissions.leadsWrite));
  const canBook = Boolean(user?.permissions.includes(permissions.appointmentsWrite));

  const params = await searchParams;
  const page = pageParam(params.page);
  const filters: LeadFilters = {
    q: firstParam(params.q),
    status: oneOf(params.status, leadStatuses),
    source: firstParam(params.source),
    from: dateKeyParam(params.from),
    to: dateKeyParam(params.to)
  };
  const filtersActive = Object.values(filters).some(Boolean);
  const timezone = await clinicTimezone();

  const [{ leads, total }, sources] = await Promise.all([
    loadLeads(page, leadFilterWhere(filters, timezone)),
    prisma.lead.groupBy({ by: ["source"], where: { source: { not: null } }, orderBy: { source: "asc" } })
  ]);
  const filterFields: FilterField[] = [
    {
      type: "search",
      name: "q",
      label: "Клиент, номер, комментарий",
      value: filters.q,
      placeholder: "Имя, телефон, L-…"
    },
    {
      type: "select",
      name: "status",
      label: "Статус",
      value: filters.status,
      options: leadStatuses.map((status) => ({ value: status, label: leadStatusLabels[status] }))
    },
    {
      type: "select",
      name: "source",
      label: "Источник",
      value: filters.source,
      options: sources.flatMap((item) =>
        item.source ? [{ value: item.source, label: item.source }] : []
      )
    },
    { type: "date", name: "from", label: "С", value: filters.from },
    { type: "date", name: "to", label: "По", value: filters.to }
  ];

  const columns: Column<LeadRow>[] = [
    {
      key: "number",
      header: "Номер",
      className: "font-medium tabular-nums",
      cell: (lead) => lead.publicNumber
    },
    {
      key: "client",
      header: "Клиент",
      cell: (lead) => (
        <div>
          <Link href={`/admin/clients/${lead.clientId}`} className="font-medium text-primary hover:underline">
            {lead.client.firstName}
          </Link>
          <a className="mt-0.5 block text-muted-foreground hover:text-foreground" href={`tel:${lead.client.phone}`}>
            {lead.client.phone}
          </a>
        </div>
      )
    },
    { key: "service", header: "Услуга", cell: (lead) => lead.service?.name ?? "Не указана" },
    {
      key: "status",
      header: "Статус",
      cell: (lead) => <Badge className={leadStatusClasses[lead.status]}>{leadStatusLabels[lead.status]}</Badge>
    },
    {
      key: "assignee",
      header: "Ответственный",
      cell: (lead) => lead.assignedUser?.name ?? <span className="text-muted-foreground">Не назначен</span>
    },
    {
      key: "created",
      header: "Создана",
      className: "whitespace-nowrap text-muted-foreground",
      cell: (lead) => formatClinicDateTime(lead.createdAt, timezone)
    },
    {
      key: "actions",
      header: "Действия",
      hidden: !canWrite,
      cell: (lead) => (
        <div className="flex flex-wrap items-center gap-2">
          <LeadStatusControl currentStatus={lead.status} leadId={lead.id} />
          {canBook && ["NEW", "IN_PROGRESS", "NO_CONTACT", "WAITING_FOR_CLIENT"].includes(lead.status) && (
            <Link
              href={`/admin/appointments/new?leadId=${lead.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:brightness-95"
            >
              <CalendarPlus className="h-4 w-4" />
              Записать
            </Link>
          )}
        </div>
      )
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ClipboardList}
        title="Заявки"
        description="Обрабатывайте обращения, меняйте статус и фиксируйте причину перехода."
        actions={
          canWrite && (
            <Link
              href="/admin/leads/new"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:brightness-95"
            >
              <MessageSquarePlus className="h-4 w-4" />
              Новое обращение
            </Link>
          )
        }
      />
      <ListFilters action="/admin/leads" fields={filterFields} active={filtersActive} />
      {filtersActive && <p className="text-sm text-muted-foreground">Найдено заявок: {total}</p>}
      {leads.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={filtersActive ? "Ничего не найдено" : "Заявок пока нет"}
          description={filtersActive ? "Измените фильтры." : "Новые обращения появятся здесь."}
        />
      ) : (
        <>
          <DataTable columns={columns} rows={leads} getRowKey={(lead) => lead.id} minWidth={900} />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            basePath="/admin/leads"
            params={filters}
          />
        </>
      )}
    </div>
  );
}

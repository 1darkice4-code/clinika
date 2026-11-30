import Link from "next/link";
import { ClipboardList } from "lucide-react";
import type { LeadStatus, Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { DataTable, type Column } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { LeadActions } from "@/components/admin/lead-actions";
import { ListFilters } from "@/components/admin/list-filters";
import { NewLeadPanel } from "@/components/admin/new-lead-panel";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { OPEN_LEAD_STATUSES } from "@/domain/crm/lead-flow";
import { sourceLabel } from "@/domain/crm/source-labels";
import { leadStatusClasses, leadStatusLabels } from "@/domain/crm/status-labels";
import { formatClinicDateTime } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 50;

const groups: Record<string, { label: string; statuses: LeadStatus[] | null }> = {
  open: { label: "В работе", statuses: OPEN_LEAD_STATUSES },
  new: { label: "Новые", statuses: ["NEW"] },
  booked: { label: "Записаны", statuses: ["BOOKED"] },
  closed: { label: "Отказы и закрытые", statuses: ["DECLINED", "SPAM", "CLOSED"] },
  all: { label: "Все", statuses: null }
};

type LeadRow = Prisma.LeadGetPayload<{
  include: { client: true; service: true; assignedUser: true };
}>;

function searchWhere(query: string): Prisma.LeadWhereInput {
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

export default async function LeadsPage({
  searchParams
}: {
  searchParams: Promise<{ page?: string; group?: string; q?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, permissions.leadsRead)) return <AccessDenied />;
  const canWrite = hasPermission(user, permissions.leadsWrite);
  const canBook = hasPermission(user, permissions.appointmentsWrite);

  const params = await searchParams;
  const group = params.group && groups[params.group] ? params.group : "open";
  const query = (params.q ?? "").trim();
  const page = Math.max(1, Number(params.page) || 1);
  const statuses = groups[group].statuses;
  const where: Prisma.LeadWhereInput = {
    ...(statuses ? { status: { in: statuses } } : {}),
    ...searchWhere(query)
  };

  const [leads, total, counts, settings] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { client: true, service: true, assignedUser: true }
    }),
    prisma.lead.count({ where }),
    prisma.lead.groupBy({ by: ["status"], _count: true }),
    prisma.clinicSettings.findFirst({ select: { timezone: true } })
  ]);
  const timezone = settings?.timezone ?? "Asia/Chita";
  const countOf = (list: LeadStatus[]) =>
    counts.filter((item) => list.includes(item.status)).reduce((sum, item) => sum + item._count, 0);

  const columns: Column<LeadRow>[] = [
    {
      key: "client",
      header: "Клиент",
      cell: (lead) => (
        <div>
          <Link href={`/admin/clients/${lead.clientId}`} className="font-medium hover:underline">
            {`${lead.client.firstName} ${lead.client.lastName ?? ""}`.trim()}
          </Link>
          <a
            className="mt-0.5 block whitespace-nowrap text-muted-foreground hover:text-foreground"
            href={`tel:${lead.client.phone.replace(/[^\d+]/g, "")}`}
          >
            {lead.client.phone}
          </a>
        </div>
      )
    },
    {
      key: "request",
      header: "Что нужно",
      className: "max-w-md",
      cell: (lead) => (
        <div>
          <p>{lead.service?.name ?? <span className="text-muted-foreground">Услуга не выбрана</span>}</p>
          {lead.comment && <p className="mt-0.5 text-muted-foreground">«{lead.comment}»</p>}
          {lead.preferredContactTime && (
            <p className="mt-0.5 text-xs text-muted-foreground">Удобно связаться: {lead.preferredContactTime}</p>
          )}
          {lead.declineReason && (
            <p className="mt-0.5 text-xs text-muted-foreground">Причина отказа: {lead.declineReason}</p>
          )}
        </div>
      )
    },
    {
      key: "status",
      header: "Статус",
      cell: (lead) => <Badge className={leadStatusClasses[lead.status]}>{leadStatusLabels[lead.status]}</Badge>
    },
    {
      key: "created",
      header: "Создана",
      className: "whitespace-nowrap",
      cell: (lead) => (
        <div>
          <p className="tabular-nums">{formatClinicDateTime(lead.createdAt, timezone)}</p>
          <p className="text-xs text-muted-foreground">
            {[sourceLabel(lead.source), lead.assignedUser?.name].filter(Boolean).join(" · ")}
          </p>
        </div>
      )
    },
    {
      key: "actions",
      header: "",
      hidden: !canWrite,
      cell: (lead) => (
        <LeadActions
          leadId={lead.id}
          publicNumber={lead.publicNumber}
          status={lead.status}
          canBook={canBook}
          client={{
            id: lead.clientId,
            name: `${lead.client.firstName} ${lead.client.lastName ?? ""}`.trim(),
            phone: lead.client.phone
          }}
          serviceId={lead.serviceId}
          specialistId={lead.preferredSpecialistId}
        />
      )
    }
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ClipboardList}
        title="Заявки"
        description="Обращения, по которым клиент ещё не записан. Кнопка «Записать» создаёт запись и закрывает заявку."
        actions={canWrite && <NewLeadPanel />}
      />
      <ListFilters
        basePath="/admin/leads"
        values={{ group: group === "open" ? undefined : group, q: query || undefined }}
        tabs={{
          name: "group",
          options: Object.entries(groups).map(([value, item]) => ({
            value,
            label: item.label,
            count: item.statuses && value !== "closed" ? countOf(item.statuses) : undefined
          }))
        }}
        fields={[{ kind: "search", name: "q", placeholder: "Имя, телефон или номер заявки" }]}
      />
      {leads.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={query ? "Ничего не найдено" : group === "open" ? "Все заявки обработаны" : "Заявок нет"}
          description={query ? "Измените запрос поиска." : "Новые обращения с сайта и из мессенджеров появятся здесь."}
        />
      ) : (
        <>
          <DataTable columns={columns} rows={leads} getRowKey={(lead) => lead.id} minWidth={960} />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            basePath="/admin/leads"
            params={{ group: group === "open" ? undefined : group, q: query || undefined }}
          />
        </>
      )}
    </div>
  );
}

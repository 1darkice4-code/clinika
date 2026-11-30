import Link from "next/link";
import { Download, UserPlus, Users } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { loadActiveChannels } from "@/domain/booking/admin-booking-options";
import { clientTextSearch } from "@/domain/crm/list-filters";
import { loadDebts } from "@/domain/finance/debts";
import { matchChannel } from "@/domain/marketing/channels";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters, type FilterField } from "@/components/admin/list-filters";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Pagination } from "@/components/admin/pagination";
import { prisma } from "@/lib/prisma";
import { firstParam, pageParam, type SearchParamValue } from "@/lib/search-params";

const PAGE_SIZE = 50;

type ClientRow = Prisma.ClientGetPayload<{
  include: { tags: { include: { tag: true } }; _count: { select: { leads: true; appointments: true } } };
}>;

/** Клиенты, чей первый источник относится к каналу (по тем же правилам, что отчёт маркетинга). */
async function clientIdsFromChannel(channelId: string): Promise<string[]> {
  const [channels, clients] = await Promise.all([
    prisma.marketingChannel.findMany({ select: { id: true, name: true, sourceKeys: true } }),
    prisma.client.findMany({
      where: { deletedAt: null },
      select: { id: true, firstAttribution: { select: { source: true } } }
    })
  ]);
  return clients
    .filter((client) => matchChannel(client.firstAttribution?.source, channels)?.id === channelId)
    .map((client) => client.id);
}

async function clientIdsWithDebt(): Promise<string[]> {
  const debts = await loadDebts(3650);
  return [...new Set(debts.map((item) => item.appointment.client.id))];
}

function intersect(sets: string[][]): string[] {
  const [first, ...rest] = sets;
  return (first ?? []).filter((id) => rest.every((set) => set.includes(id)));
}

export default async function ClientsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.clientsRead);
  const canExport = hasPermission(user, permissions.clientsExport);
  const canCreate = hasPermission(user, permissions.clientsWrite);

  const params = await searchParams;
  const query = firstParam(params.q);
  const tagId = firstParam(params.tag);
  const channelId = firstParam(params.channel);
  const withDebt = firstParam(params.debt) === "1";
  const page = pageParam(params.page);
  const filtersActive = Boolean(query || tagId || channelId || withDebt);

  const idSets = await Promise.all([
    channelId ? clientIdsFromChannel(channelId) : null,
    withDebt ? clientIdsWithDebt() : null
  ]);
  const restrictedIds = idSets.filter((set): set is string[] => set !== null);
  const where: Prisma.ClientWhereInput = {
    deletedAt: null,
    ...(clientTextSearch(query) ?? {}),
    ...(tagId ? { tags: { some: { tagId } } } : {}),
    ...(restrictedIds.length > 0 ? { id: { in: intersect(restrictedIds) } } : {})
  };

  const [tags, channels] = await Promise.all([
    prisma.tag.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    loadActiveChannels()
  ]);
  const filterFields: FilterField[] = [
    {
      type: "search",
      name: "q",
      label: "Поиск",
      value: query,
      placeholder: "Имя, телефон или email"
    },
    {
      type: "select",
      name: "tag",
      label: "Тег",
      value: tagId,
      options: tags.map((tag) => ({ value: tag.id, label: tag.name }))
    },
    {
      type: "select",
      name: "channel",
      label: "Откуда пришёл",
      value: channelId,
      options: channels.map((channel) => ({ value: channel.id, label: channel.name }))
    },
    { type: "checkbox", name: "debt", label: "Есть долг", checked: withDebt }
  ];

  const [clients, total] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { tags: { include: { tag: true } }, _count: { select: { leads: true, appointments: true } } }
    }),
    prisma.client.count({ where })
  ]);

  const columns: Column<ClientRow>[] = [
    {
      key: "name",
      header: "Имя",
      className: "font-medium",
      cell: (client) => (
        <Link href={`/admin/clients/${client.id}`} className="text-primary hover:underline">
          {client.firstName} {client.lastName ?? ""}
        </Link>
      )
    },
    { key: "phone", header: "Телефон", className: "whitespace-nowrap", cell: (client) => client.phone },
    {
      key: "email",
      header: "Email",
      cell: (client) => client.email ?? <span className="text-muted-foreground">—</span>
    },
    {
      key: "tags",
      header: "Теги",
      cell: (client) => (
        <div className="flex flex-wrap gap-1">
          {client.tags.length === 0 && <span className="text-muted-foreground">—</span>}
          {client.tags.map((item) => (
            <Badge key={item.tag.id}>{item.tag.name}</Badge>
          ))}
        </div>
      )
    },
    { key: "leads", header: "Заявки", align: "right", className: "tabular-nums", cell: (client) => client._count.leads },
    {
      key: "appointments",
      header: "Записи",
      align: "right",
      className: "tabular-nums",
      cell: (client) => client._count.appointments
    },
    {
      key: "created",
      header: "Создан",
      className: "whitespace-nowrap text-muted-foreground",
      cell: (client) => client.createdAt.toLocaleDateString("ru-RU")
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Users}
        title="Клиенты"
        description={`Всего: ${total}`}
        actions={
          <>
            {canCreate && (
              <Link
                href="/admin/clients/new"
                className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm hover:brightness-95"
              >
                <UserPlus className="h-4 w-4" />
                Добавить клиента
              </Link>
            )}
            {canExport && (
              <a
                href="/api/admin/export/clients"
                className="inline-flex h-10 items-center gap-2 rounded-md border bg-card px-3.5 text-sm font-medium transition hover:bg-muted"
              >
                <Download className="h-4 w-4" />
                Экспорт CSV
              </a>
            )}
          </>
        }
      />

      <ListFilters action="/admin/clients" fields={filterFields} active={filtersActive} />

      {clients.length === 0 ? (
        <EmptyState
          icon={Users}
          title={filtersActive ? "Ничего не найдено" : "Клиентов пока нет"}
          description={
            filtersActive ? "Измените фильтры." : "Они появятся после первой заявки или записи."
          }
        />
      ) : (
        <>
          <DataTable columns={columns} rows={clients} getRowKey={(client) => client.id} minWidth={900} />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            basePath="/admin/clients"
            params={{ q: query, tag: tagId, channel: channelId, debt: withDebt ? "1" : undefined }}
          />
        </>
      )}
    </div>
  );
}

import Link from "next/link";
import { Download, UserPlus, Users } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { ClientFormPanel } from "@/components/admin/client-form-panel";
import { DataTable, type Column } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters } from "@/components/admin/list-filters";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { formatClinicDate } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 50;

const visitFilter = { deletedAt: null, status: { notIn: ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC", "RESCHEDULED"] } } satisfies Prisma.AppointmentWhereInput;

type ClientRow = Prisma.ClientGetPayload<{
  include: {
    tags: { include: { tag: true } };
    appointments: { select: { startsAtUtc: true } };
    _count: { select: { appointments: true } };
  };
}>;

function buildWhere(query: string, tagId?: string): Prisma.ClientWhereInput {
  const base: Prisma.ClientWhereInput = { deletedAt: null, ...(tagId ? { tags: { some: { tagId } } } : {}) };
  if (!query) return base;

  const or: Prisma.ClientWhereInput[] = [{ email: { contains: query, mode: "insensitive" } }];
  // «Имя Фамилия» ищется по словам в любом порядке.
  const words = query.split(/\s+/).filter((word) => /\p{L}/u.test(word));
  if (words.length > 0) {
    or.push({
      AND: words.map((word) => ({
        OR: [
          { firstName: { contains: word, mode: "insensitive" } },
          { lastName: { contains: word, mode: "insensitive" } }
        ]
      }))
    });
  }
  const digits = query.replace(/\D/g, "");
  const phoneDigits = digits.length > 1 && /^[78]/.test(digits) ? digits.slice(1) : digits;
  if (phoneDigits.length >= 3) or.push({ normalizedPhone: { contains: phoneDigits } });

  return { ...base, OR: or };
}

export default async function ClientsPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; page?: string; tag?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, permissions.clientsRead)) return <AccessDenied />;
  const canExport = hasPermission(user, permissions.clientsExport);
  const canWrite = hasPermission(user, permissions.clientsWrite);

  const { q, page: pageParam, tag } = await searchParams;
  const query = (q ?? "").trim();
  const page = Math.max(1, Number(pageParam) || 1);
  const where = buildWhere(query, tag);

  const [clients, total, tags, settings] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        tags: { include: { tag: true } },
        appointments: { where: visitFilter, orderBy: { startsAtUtc: "desc" }, take: 1, select: { startsAtUtc: true } },
        _count: { select: { appointments: { where: visitFilter } } }
      }
    }),
    prisma.client.count({ where }),
    prisma.tag.findMany({ where: { clients: { some: {} } }, orderBy: { name: "asc" } }),
    prisma.clinicSettings.findFirst({ select: { timezone: true } })
  ]);
  const timezone = settings?.timezone ?? "Asia/Chita";
  const now = new Date();

  const columns: Column<ClientRow>[] = [
    {
      key: "name",
      header: "Клиент",
      cell: (client) => (
        <Link href={`/admin/clients/${client.id}`} className="font-medium hover:underline">
          {`${client.firstName} ${client.lastName ?? ""}`.trim()}
        </Link>
      )
    },
    {
      key: "phone",
      header: "Телефон",
      className: "whitespace-nowrap",
      cell: (client) => (
        <a href={`tel:${client.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">
          {client.phone}
        </a>
      )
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
    {
      key: "appointments",
      header: "Записей",
      align: "right",
      className: "tabular-nums",
      cell: (client) => client._count.appointments
    },
    {
      key: "last",
      header: "Последняя запись",
      className: "whitespace-nowrap",
      cell: (client) => {
        const last = client.appointments[0]?.startsAtUtc;
        if (!last) return <span className="text-muted-foreground">—</span>;
        return (
          <span>
            {formatClinicDate(last, timezone)}
            {last > now && <span className="ml-2 text-xs text-emerald-600">предстоит</span>}
          </span>
        );
      }
    },
    {
      key: "created",
      header: "В базе с",
      className: "whitespace-nowrap text-muted-foreground",
      cell: (client) => formatClinicDate(client.createdAt, timezone)
    }
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Users}
        title="Клиенты"
        description={`Найдено: ${total}`}
        actions={
          <>
            {canExport && (
              <a
                href="/api/admin/export/clients"
                className="inline-flex h-10 items-center gap-2 rounded-md border bg-card px-3.5 text-sm font-medium transition hover:bg-muted"
              >
                <Download className="h-4 w-4" />
                Экспорт CSV
              </a>
            )}
            {canWrite && (
              <ClientFormPanel
                triggerVariant="primary"
                trigger={
                  <>
                    <UserPlus className="h-4 w-4" />
                    Новый клиент
                  </>
                }
              />
            )}
          </>
        }
      />

      <ListFilters
        basePath="/admin/clients"
        values={{ q: query || undefined, tag }}
        fields={[
          { kind: "search", name: "q", placeholder: "Имя, телефон или email" },
          ...(tags.length > 0
            ? [
                {
                  kind: "select" as const,
                  name: "tag",
                  label: "Все теги",
                  options: tags.map((item) => ({ value: item.id, label: item.name }))
                }
              ]
            : [])
        ]}
      />

      {clients.length === 0 ? (
        <EmptyState
          icon={Users}
          title={query || tag ? "Ничего не найдено" : "Клиентов пока нет"}
          description={query || tag ? "Измените запрос или сбросьте фильтры." : "Добавьте первого клиента кнопкой «Новый клиент»."}
        />
      ) : (
        <>
          <DataTable columns={columns} rows={clients} getRowKey={(client) => client.id} minWidth={860} />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            basePath="/admin/clients"
            params={{ q: query, tag }}
          />
        </>
      )}
    </div>
  );
}

import Link from "next/link";
import { Ticket } from "lucide-react";
import { permissions } from "@/config/permissions";
import { ActionButton } from "@/components/admin/action-button";
import { DataTable, type Column } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { SellPackageForm } from "@/components/admin/sell-package-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone, loadPackageServiceOptions } from "@/domain/booking/admin-booking-options";
import { packageStateClasses, packageStateLabels } from "@/domain/crm/finance-labels";
import { formatRub, netPaid } from "@/domain/finance/money";
import { packageRemaining, packageState } from "@/domain/package/client-package";
import { formatClinicDate, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

export default async function PackagesPage({
  searchParams
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.financeRead);
  const canWrite = hasPermission(user, permissions.financeWrite);
  const showAll = (await searchParams).show === "all";
  const timezone = await clinicTimezone();
  const now = new Date();

  const [packages, services] = await Promise.all([
    prisma.clientPackage.findMany({
      where: showAll ? {} : { status: "ACTIVE" },
      orderBy: { purchasedAt: "desc" },
      take: 300,
      include: {
        client: { select: { id: true, firstName: true, lastName: true, phone: true } },
        service: { select: { name: true } },
        payments: true,
        _count: { select: { usages: true } }
      }
    }),
    loadPackageServiceOptions()
  ]);

  const rows = packages.map((item) => ({
    item,
    state: packageState({
      status: item.status,
      totalSessions: item.totalSessions,
      usedSessions: item._count.usages,
      expiresAt: item.expiresAt,
      now
    }),
    paid: netPaid(item.payments)
  }));
  type Row = (typeof rows)[number];

  const columns: Column<Row>[] = [
    {
      key: "client",
      header: "Клиент",
      cell: ({ item }) => (
        <Link
          href={`/admin/clients/${item.client.id}`}
          className="font-medium text-primary hover:underline"
        >
          {item.client.firstName} {item.client.lastName ?? ""}
        </Link>
      )
    },
    { key: "title", header: "Абонемент", cell: ({ item }) => item.title },
    {
      key: "sessions",
      header: "Сеансы",
      className: "tabular-nums",
      cell: ({ item }) =>
        `${item._count.usages} из ${item.totalSessions} · осталось ${packageRemaining(item.totalSessions, item._count.usages)}`
    },
    {
      key: "price",
      header: "Цена / оплачено",
      className: "tabular-nums",
      cell: ({ item, paid }) => (
        <span className={paid < item.price ? "text-destructive" : undefined}>
          {formatRub(item.price)} / {formatRub(paid)}
        </span>
      )
    },
    {
      key: "expires",
      header: "До",
      className: "whitespace-nowrap",
      cell: ({ item }) =>
        item.expiresAt ? formatClinicDate(item.expiresAt, timezone) : "Бессрочно"
    },
    {
      key: "state",
      header: "Статус",
      cell: ({ state }) => (
        <Badge className={packageStateClasses[state]}>{packageStateLabels[state]}</Badge>
      )
    },
    {
      key: "actions",
      header: "",
      hidden: !canWrite,
      cell: ({ item, state }) =>
        state === "CANCELLED" ? (
          <ActionButton
            url={`/api/admin/packages/${item.id}`}
            method="PATCH"
            body={{ status: "ACTIVE" }}
            variant="ghost"
          >
            Восстановить
          </ActionButton>
        ) : (
          <ActionButton
            url={`/api/admin/packages/${item.id}`}
            method="PATCH"
            body={{ status: "CANCELLED" }}
            confirmText="Отменить абонемент? Деньги возвращаются отдельным возвратом в карточке клиента."
            variant="ghost"
          >
            Отменить
          </ActionButton>
        )
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Ticket}
        title="Абонементы"
        description="Курсы на несколько сеансов: оплата сразу, сеансы списываются с каждого визита."
        actions={
          <Link
            href={showAll ? "/admin/packages" : "/admin/packages?show=all"}
            className="inline-flex h-10 items-center rounded-md border bg-card px-3.5 text-sm font-medium hover:bg-muted"
          >
            {showAll ? "Только активные" : "Все абонементы"}
          </Link>
        }
      />
      {canWrite && (
        <Card>
          <CardHeader>
            <CardTitle>Оформить абонемент</CardTitle>
          </CardHeader>
          <CardContent>
            <SellPackageForm services={services} today={formatDateInTimezone(now, timezone)} />
          </CardContent>
        </Card>
      )}
      {rows.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="Абонементов пока нет"
          description="Оформленные курсы появятся здесь."
        />
      ) : (
        <DataTable columns={columns} rows={rows} getRowKey={({ item }) => item.id} minWidth={980} />
      )}
    </div>
  );
}

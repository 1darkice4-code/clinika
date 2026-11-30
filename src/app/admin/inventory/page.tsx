import Link from "next/link";
import { Boxes } from "lucide-react";
import { permissions } from "@/config/permissions";
import { DataTable, type Column } from "@/components/admin/data-table";
import { InventoryItemForm, StockMovementForm } from "@/components/admin/inventory-forms";
import { PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import {
  stockReasonLabels,
  stockStatusClasses,
  stockStatusLabels
} from "@/domain/crm/finance-labels";
import { formatRub } from "@/domain/finance/money";
import {
  averageUnitCost,
  expiringBatches,
  stockLevel,
  stockStatus
} from "@/domain/inventory/stock";
import { formatClinicDate, formatClinicDateTime, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

export default async function InventoryPage() {
  const user = await getCurrentUser();
  assertPermission(user, permissions.inventoryRead);
  const canWrite = hasPermission(user, permissions.inventoryWrite);
  const timezone = await clinicTimezone();
  const now = new Date();

  const [items, recent] = await Promise.all([
    prisma.inventoryItem.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: { movements: { select: { delta: true, unitCost: true, expiresAt: true } } }
    }),
    prisma.stockMovement.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        item: { select: { name: true, unit: true } },
        appointment: { select: { id: true, publicNumber: true } }
      }
    })
  ]);

  const rows = items.map((item) => {
    const level = stockLevel(item.movements);
    return {
      item,
      level,
      status: stockStatus(level, item.minStock),
      unitCost: averageUnitCost(item.movements),
      expiring: expiringBatches(item.movements, now, 60)
    };
  });
  type Row = (typeof rows)[number];
  const alerts = rows.filter((row) => row.item.isActive && row.status !== "OK");

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Позиция",
      cell: ({ item }) => (
        <details>
          <summary className="cursor-pointer font-medium">
            {item.name}
            {!item.isActive && (
              <span className="ml-2 text-xs text-muted-foreground">не используется</span>
            )}
          </summary>
          {canWrite && (
            <div className="mt-3">
              <InventoryItemForm item={item} />
            </div>
          )}
        </details>
      )
    },
    {
      key: "level",
      header: "Остаток",
      align: "right",
      className: "tabular-nums",
      cell: ({ item, level }) => `${level} ${item.unit}`
    },
    {
      key: "min",
      header: "Минимум",
      align: "right",
      className: "tabular-nums",
      cell: ({ item }) => item.minStock
    },
    {
      key: "cost",
      header: "Ср. цена",
      align: "right",
      className: "tabular-nums",
      cell: ({ unitCost }) => (unitCost === null ? "—" : formatRub(unitCost))
    },
    {
      key: "expiring",
      header: "Срок годности",
      cell: ({ expiring }) =>
        expiring.length === 0 ? (
          "—"
        ) : (
          <span className="text-amber-700 dark:text-amber-300">
            {formatClinicDate(expiring[0]!.expiresAt!, timezone)}
          </span>
        )
    },
    {
      key: "status",
      header: "Статус",
      cell: ({ status }) => (
        <Badge className={stockStatusClasses[status]}>{stockStatusLabels[status]}</Badge>
      )
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Boxes}
        title="Склад"
        description="Препараты и расходники: приход, расход на процедуры, остатки и сроки годности."
      />
      {alerts.length > 0 && (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
          Пора заказать:{" "}
          {alerts.map((row) => `${row.item.name} (${row.level} ${row.item.unit})`).join(", ")}.
        </p>
      )}
      <DataTable columns={columns} rows={rows} getRowKey={({ item }) => item.id} minWidth={860} />
      {canWrite && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Приход, расход, списание</CardTitle>
            </CardHeader>
            <CardContent>
              <StockMovementForm
                items={items.filter((item) => item.isActive)}
                today={formatDateInTimezone(now, timezone)}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Новая позиция</CardTitle>
            </CardHeader>
            <CardContent>
              <InventoryItemForm />
            </CardContent>
          </Card>
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Последние движения</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-sm">
            {recent.map((movement) => (
              <li
                key={movement.id}
                className="flex flex-wrap justify-between gap-2 rounded-md border p-3"
              >
                <span>
                  <span
                    className={`font-medium tabular-nums ${movement.delta < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-300"}`}
                  >
                    {movement.delta > 0 ? "+" : ""}
                    {movement.delta} {movement.item.unit}
                  </span>{" "}
                  · {movement.item.name} · {stockReasonLabels[movement.reason]}
                  {movement.appointment && (
                    <>
                      {" "}
                      ·{" "}
                      <Link
                        href={`/admin/appointments/${movement.appointment.id}`}
                        className="text-primary hover:underline"
                      >
                        {movement.appointment.publicNumber}
                      </Link>
                    </>
                  )}
                  {movement.comment && ` · ${movement.comment}`}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatClinicDateTime(movement.createdAt, timezone)}
                </span>
              </li>
            ))}
            {recent.length === 0 && (
              <li className="text-muted-foreground">Движений пока не было.</li>
            )}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

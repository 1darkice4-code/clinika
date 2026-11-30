import { BadgeRussianRuble } from "lucide-react";
import { permissions } from "@/config/permissions";
import { DataTable, type Column } from "@/components/admin/data-table";
import { MonthSwitcher } from "@/components/admin/month-switcher";
import { PageHeader } from "@/components/admin/page-header";
import { PayrollForm } from "@/components/admin/payroll-form";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { formatRub } from "@/domain/finance/money";
import { monthKeyOf, monthRange, parseMonthKey } from "@/domain/finance/period";
import { payrollLine, visitValue } from "@/domain/payroll/payroll";
import { prisma } from "@/lib/prisma";

export default async function PayrollPage({
  searchParams
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.payrollManage);
  const timezone = await clinicTimezone();
  const month = parseMonthKey((await searchParams).month, monthKeyOf(new Date(), timezone));
  const { startUtc, endUtc } = monthRange(month, timezone);

  const [specialists, visits] = await Promise.all([
    prisma.specialist.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
    prisma.appointment.findMany({
      where: {
        deletedAt: null,
        status: "COMPLETED",
        specialistId: { not: null },
        startsAtUtc: { gte: startUtc, lt: endUtc }
      },
      select: {
        specialistId: true,
        priceAtBooking: true,
        discountAmount: true,
        packageUsage: { select: { package: { select: { price: true, totalSessions: true } } } }
      }
    })
  ]);

  const rows = specialists.map((specialist) => {
    const own = visits.filter((visit) => visit.specialistId === specialist.id);
    const revenue = own.reduce(
      (sum, visit) =>
        sum +
        visitValue({
          priceAtBooking: visit.priceAtBooking,
          discountAmount: visit.discountAmount,
          package: visit.packageUsage?.package ?? null
        }),
      0
    );
    return {
      specialist,
      visits: own.length,
      revenue,
      ...payrollLine({
        commissionPercent: specialist.commissionPercent,
        salaryFixed: specialist.salaryFixed,
        revenue
      })
    };
  });
  type Row = (typeof rows)[number];
  const total = rows.reduce((sum, row) => sum + row.total, 0);

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Специалист",
      className: "font-medium",
      cell: ({ specialist }) => `${specialist.firstName} ${specialist.lastName}`
    },
    {
      key: "visits",
      header: "Визитов",
      align: "right",
      className: "tabular-nums",
      cell: ({ visits }) => visits
    },
    {
      key: "revenue",
      header: "Оказано на",
      align: "right",
      className: "tabular-nums",
      cell: ({ revenue }) => formatRub(revenue)
    },
    {
      key: "commission",
      header: "Процент",
      align: "right",
      className: "tabular-nums",
      cell: ({ commission }) => formatRub(commission)
    },
    {
      key: "fixed",
      header: "Оклад",
      align: "right",
      className: "tabular-nums",
      cell: ({ specialist }) => formatRub(specialist.salaryFixed)
    },
    {
      key: "total",
      header: "К выплате",
      align: "right",
      className: "font-semibold tabular-nums",
      cell: ({ total }) => formatRub(total)
    },
    {
      key: "terms",
      header: "Условия",
      cell: ({ specialist }) => (
        <PayrollForm
          specialistId={specialist.id}
          commissionPercent={specialist.commissionPercent}
          salaryFixed={specialist.salaryFixed}
        />
      )
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BadgeRussianRuble}
        title="Зарплата"
        description="Оклад плюс процент от оказанных визитов специалиста. Визит по абонементу считается по цене сеанса абонемента."
        actions={<MonthSwitcher month={month} basePath="/admin/payroll" />}
      />
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={({ specialist }) => specialist.id}
        minWidth={1000}
      />
      <p className="text-sm text-muted-foreground">
        Итого к выплате за месяц:{" "}
        <span className="font-semibold text-foreground">{formatRub(total)}</span>. Лазерные визиты
        засчитываются оператору, назначенному в записи.
      </p>
    </div>
  );
}

import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  Download,
  PiggyBank,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet
} from "lucide-react";
import { permissions } from "@/config/permissions";
import { ActionButton } from "@/components/admin/action-button";
import { ExpenseForm } from "@/components/admin/expense-form";
import { MonthSwitcher } from "@/components/admin/month-switcher";
import { PageHeader } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone, loadActiveChannels } from "@/domain/booking/admin-booking-options";
import {
  expenseCategoryLabels,
  paymentKindClasses,
  paymentKindLabels,
  paymentMethodLabels
} from "@/domain/crm/finance-labels";
import { loadDebts } from "@/domain/finance/debts";
import { averageCheck, formatRub, profitAndLoss, totalsByMethod } from "@/domain/finance/money";
import { dayRange, monthKeyOf, monthLabel, monthRange, parseMonthKey, shiftMonth } from "@/domain/finance/period";
import { ACCOUNTANT_EXPORTS, accountantExportLabels } from "@/domain/finance/accountant-export";
import { isRevenuePayment } from "@/domain/finance/gift-certificate";
import {
  addDaysToDateKey,
  formatClinicDate,
  formatClinicDateTime,
  formatDateInTimezone
} from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

export default async function FinancePage({
  searchParams
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.financeRead);
  const timezone = await clinicTimezone();
  const now = new Date();
  // Администратор видит только кассу за сегодня и долги; выручка, расходы и прибыль — владельцу.
  if (!hasPermission(user, permissions.financeReports))
    return <CashierView timezone={timezone} now={now} />;
  const canWrite = hasPermission(user, permissions.financeReports);
  const month = parseMonthKey((await searchParams).month, monthKeyOf(now, timezone));
  const { startUtc, endUtc } = monthRange(month, timezone);
  const today = formatDateInTimezone(now, timezone);
  const todayRange = dayRange(today, timezone);

  const [payments, expenses, todayPayments, completedVisits, debts, channels] = await Promise.all([
    prisma.payment.findMany({
      where: { paidAt: { gte: startUtc, lt: endUtc } },
      orderBy: { paidAt: "desc" },
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
        appointment: { select: { id: true, publicNumber: true } },
        package: { select: { title: true } }
      }
    }),
    prisma.expense.findMany({
      where: { spentAt: { gte: startUtc, lt: endUtc } },
      orderBy: { spentAt: "desc" },
      include: { channel: { select: { name: true } } }
    }),
    prisma.payment.findMany({
      where: { paidAt: { gte: todayRange.startUtc, lt: todayRange.endUtc } }
    }),
    prisma.appointment.count({
      where: { deletedAt: null, status: "COMPLETED", startsAtUtc: { gte: startUtc, lt: endUtc } }
    }),
    loadDebts(),
    loadActiveChannels()
  ]);

  // Погашения сертификатом закрывают долг по визиту, но не входят в выручку: деньги получены
  // при продаже сертификата.
  const pnl = profitAndLoss({ payments: payments.filter(isRevenuePayment), expenses });
  const byMethod = totalsByMethod(payments);
  const todayByMethod = totalsByMethod(todayPayments.filter(isRevenuePayment));
  const todayTotal = Object.values(todayByMethod).reduce((sum, value) => sum + value, 0);
  const debtTotal = debts.reduce((sum, item) => sum + item.balance.due, 0);

  return (
    <div className="space-y-8">
      <PageHeader
        icon={Wallet}
        title="Финансы"
        description="Выручка, расходы, прибыль и долги по месяцам. Все суммы — по фактическим оплатам."
        actions={<MonthSwitcher month={month} basePath="/admin/finance" />}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatCard
          label="Выручка"
          value={formatRub(pnl.net)}
          hint={pnl.refunds ? `возвраты ${formatRub(pnl.refunds)}` : "за месяц"}
          icon={TrendingUp}
          tone="success"
        />
        <StatCard
          label="Расходы"
          value={formatRub(pnl.expenses)}
          hint="за месяц"
          icon={TrendingDown}
          tone="warning"
        />
        <StatCard
          label="Прибыль"
          value={formatRub(pnl.profit)}
          hint="выручка − расходы"
          icon={PiggyBank}
          tone={pnl.profit >= 0 ? "primary" : "danger"}
        />
        <StatCard
          label="Оказано визитов"
          value={completedVisits}
          hint={`средний чек ${formatRub(averageCheck(pnl.net, completedVisits))}`}
          icon={Receipt}
        />
        <StatCard
          label="Сегодня в кассе"
          value={formatRub(todayTotal)}
          hint={`наличные ${formatRub(todayByMethod.CASH)}`}
          icon={Banknote}
        />
        <StatCard
          label="Долги клиентов"
          value={formatRub(debtTotal)}
          hint={`${debts.length} визитов`}
          icon={AlertTriangle}
          tone={debtTotal > 0 ? "danger" : "default"}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>По способам оплаты</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-2 text-sm">
              {Object.entries(byMethod).map(([method, total]) => (
                <div
                  key={method}
                  className="flex justify-between gap-3 border-b pb-2 last:border-0"
                >
                  <dt>
                    {paymentMethodLabels[method as keyof typeof paymentMethodLabels]}
                    {method === "CERTIFICATE" && (
                      <span className="block text-xs text-muted-foreground">
                        погашения — не в выручке: деньги получены при продаже
                      </span>
                    )}
                  </dt>
                  <dd className="font-medium tabular-nums">{formatRub(total)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Расходы по категориям</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-2 text-sm">
              {Object.entries(pnl.expensesByCategory)
                .filter(([, total]) => total > 0)
                .map(([category, total]) => (
                  <div
                    key={category}
                    className="flex justify-between gap-3 border-b pb-2 last:border-0"
                  >
                    <dt>{expenseCategoryLabels[category as keyof typeof expenseCategoryLabels]}</dt>
                    <dd className="font-medium tabular-nums">{formatRub(total)}</dd>
                  </div>
                ))}
              {pnl.expenses === 0 && (
                <p className="text-muted-foreground">Расходов в этом месяце нет.</p>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>

      {debts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Неоплаченные визиты</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {debts.map(({ appointment, balance }) => (
                <li
                  key={appointment.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <span>
                    <Link
                      href={`/admin/appointments/${appointment.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {appointment.publicNumber}
                    </Link>{" "}
                    · {appointment.client.firstName} {appointment.client.lastName ?? ""} ·{" "}
                    {appointment.service.name} ·{" "}
                    {formatClinicDate(appointment.startsAtUtc, timezone)}
                  </span>
                  <span className="font-semibold tabular-nums text-destructive">
                    {formatRub(balance.due)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Расходы</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          {canWrite && <ExpenseForm today={today} channels={channels} />}
          <ul className="grid gap-2 text-sm">
            {expenses.map((expense) => (
              <li
                key={expense.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
              >
                <span>
                  <span className="font-medium tabular-nums">{formatRub(expense.amount)}</span> ·{" "}
                  {expenseCategoryLabels[expense.category]}
                  {expense.channel && ` · ${expense.channel.name}`}
                  {expense.description && ` · ${expense.description}`} ·{" "}
                  {formatClinicDate(expense.spentAt, timezone)}
                </span>
                {canWrite && (
                  <ActionButton
                    url={`/api/admin/expenses/${expense.id}`}
                    method="DELETE"
                    confirmText="Удалить расход?"
                    variant="ghost"
                  >
                    Удалить
                  </ActionButton>
                )}
              </li>
            ))}
            {expenses.length === 0 && <li className="text-muted-foreground">Пока пусто.</li>}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Платежи за месяц</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-sm">
            {payments.map((payment) => (
              <li
                key={payment.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 ${payment.voidedAt ? "opacity-50" : ""}`}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <Badge className={paymentKindClasses[payment.kind]}>
                    {paymentKindLabels[payment.kind]}
                  </Badge>
                  <span className="font-medium tabular-nums">{formatRub(payment.amount)}</span>
                  <span>{paymentMethodLabels[payment.method]}</span>
                  <Link
                    href={`/admin/clients/${payment.client.id}`}
                    className="text-primary hover:underline"
                  >
                    {payment.client.firstName} {payment.client.lastName ?? ""}
                  </Link>
                  {payment.appointment && (
                    <Link
                      href={`/admin/appointments/${payment.appointment.id}`}
                      className="text-muted-foreground hover:underline"
                    >
                      {payment.appointment.publicNumber}
                    </Link>
                  )}
                  {payment.package && (
                    <span className="text-muted-foreground">{payment.package.title}</span>
                  )}
                  {payment.voidedAt && (
                    <span className="text-muted-foreground">отменён: {payment.voidReason}</span>
                  )}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatClinicDateTime(payment.paidAt, timezone)}
                </span>
              </li>
            ))}
            {payments.length === 0 && (
              <li className="text-muted-foreground">Платежей в этом месяце нет.</li>
            )}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Выгрузки для бухгалтера</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <p className="text-muted-foreground">
            CSV за {monthLabel(month)} — открывается в Excel. Другой месяц — переключателем вверху.
          </p>
          <div className="flex flex-wrap gap-2">
            {ACCOUNTANT_EXPORTS.map((type) => (
              <a
                key={type}
                href={`/api/admin/export/finance?type=${type}&from=${month}-01&to=${addDaysToDateKey(`${shiftMonth(month, 1)}-01`, -1)}`}
                className="inline-flex h-10 items-center gap-2 rounded-md border bg-card px-3.5 font-medium hover:bg-muted"
              >
                <Download className="h-4 w-4" />
                {accountantExportLabels[type]}
              </a>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

async function CashierView({ timezone, now }: { timezone: string; now: Date }) {
  const today = formatDateInTimezone(now, timezone);
  const todayRange = dayRange(today, timezone);
  const [payments, debts] = await Promise.all([
    prisma.payment.findMany({
      where: { paidAt: { gte: todayRange.startUtc, lt: todayRange.endUtc } },
      orderBy: { paidAt: "desc" },
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
        appointment: { select: { id: true, publicNumber: true } },
        package: { select: { title: true } }
      }
    }),
    loadDebts()
  ]);
  const byMethod = totalsByMethod(payments.filter(isRevenuePayment));
  const total = Object.values(byMethod).reduce((sum, value) => sum + value, 0);
  const debtTotal = debts.reduce((sum, item) => sum + item.balance.due, 0);

  return (
    <div className="space-y-8">
      <PageHeader
        icon={Wallet}
        title="Касса"
        description="Оплаты за сегодня и неоплаченные визиты."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Сегодня в кассе"
          value={formatRub(total)}
          hint="все способы оплаты"
          icon={Banknote}
          tone="success"
        />
        <StatCard
          label="Наличные сегодня"
          value={formatRub(byMethod.CASH)}
          hint="для сверки кассы"
          icon={Wallet}
        />
        <StatCard
          label="Долги клиентов"
          value={formatRub(debtTotal)}
          hint={`${debts.length} визитов`}
          icon={AlertTriangle}
          tone={debtTotal > 0 ? "danger" : "default"}
        />
      </div>
      {debts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Неоплаченные визиты</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {debts.map(({ appointment, balance }) => (
                <li
                  key={appointment.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <span>
                    <Link
                      href={`/admin/appointments/${appointment.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {appointment.publicNumber}
                    </Link>{" "}
                    · {appointment.client.firstName} {appointment.client.lastName ?? ""} ·{" "}
                    {appointment.service.name} ·{" "}
                    {formatClinicDate(appointment.startsAtUtc, timezone)}
                  </span>
                  <span className="font-semibold tabular-nums text-destructive">
                    {formatRub(balance.due)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Платежи за сегодня</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-sm">
            {payments.map((payment) => (
              <li
                key={payment.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 ${payment.voidedAt ? "opacity-50" : ""}`}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <Badge className={paymentKindClasses[payment.kind]}>
                    {paymentKindLabels[payment.kind]}
                  </Badge>
                  <span className="font-medium tabular-nums">{formatRub(payment.amount)}</span>
                  <span>{paymentMethodLabels[payment.method]}</span>
                  <Link
                    href={`/admin/clients/${payment.client.id}`}
                    className="text-primary hover:underline"
                  >
                    {payment.client.firstName} {payment.client.lastName ?? ""}
                  </Link>
                  {payment.appointment && (
                    <Link
                      href={`/admin/appointments/${payment.appointment.id}`}
                      className="text-muted-foreground hover:underline"
                    >
                      {payment.appointment.publicNumber}
                    </Link>
                  )}
                  {payment.package && (
                    <span className="text-muted-foreground">{payment.package.title}</span>
                  )}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatClinicDateTime(payment.paidAt, timezone)}
                </span>
              </li>
            ))}
            {payments.length === 0 && (
              <li className="text-muted-foreground">Сегодня оплат ещё не было.</li>
            )}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

import { BarChart3 } from "lucide-react";
import { permissions } from "@/config/permissions";
import { MonthSwitcher } from "@/components/admin/month-switcher";
import { PageHeader } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadMonthReport, type BreakdownRow } from "@/domain/analytics/month-report";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { formatRub } from "@/domain/finance/money";
import { monthKeyOf, monthLabel, parseMonthKey } from "@/domain/finance/period";

function Bars({ rows, showMoney }: { rows: BreakdownRow[]; showMoney: boolean }) {
  const max = Math.max(1, ...rows.map((row) => (showMoney ? row.value : row.count)));
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Оказанных визитов за месяц нет.</p>;
  }
  return (
    <div className="grid gap-2">
      {rows.map((row) => (
        <div key={row.name} className="grid gap-1">
          <div className="flex justify-between gap-3 text-sm">
            <span className="font-medium">{row.name}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {row.count} виз.{showMoney ? ` · ${formatRub(row.value)}` : ""}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${Math.round(((showMoney ? row.value : row.count) / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

const pct = (value: number | null) => (value === null ? "—" : `${value}%`);

export default async function AnalyticsPage({
  searchParams
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.analyticsRead);
  // Суммы оказанных услуг — денежные показатели владельца.
  const showMoney = hasPermission(user, permissions.financeReports);
  const timezone = await clinicTimezone();
  const month = parseMonthKey((await searchParams).month, monthKeyOf(new Date(), timezone));
  const report = await loadMonthReport(month, timezone);

  const stats: {
    label: string;
    value: number | string;
    tone?: "primary" | "success" | "warning";
  }[] = [
    { label: "Заявки", value: report.funnel.leads },
    {
      label: "Из них записаны",
      value: `${report.funnel.bookedLeads} · ${pct(report.rates.leadToBooking)}`,
      tone: "primary"
    },
    { label: "Записей создано", value: report.funnel.appointmentsCreated },
    { label: "Визитов в месяце", value: report.funnel.scheduled },
    { label: "Оказано", value: report.funnel.completed, tone: "success" },
    { label: "Неявки", value: `${report.noShows} · ${pct(report.rates.noShow)}`, tone: "warning" },
    { label: "Отмены", value: `${report.cancelled} · ${pct(report.rates.cancellation)}` },
    ...(showMoney ? [{ label: "Оказано на сумму", value: formatRub(report.revenue) }] : [])
  ];
  const maxSource = Math.max(1, ...report.sources.map((source) => source.count));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BarChart3}
        title="Аналитика"
        description={`Воронка, неявки и оказанные визиты за ${monthLabel(month)}.`}
        actions={<MonthSwitcher month={month} basePath="/admin/analytics" />}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <StatCard
            key={stat.label}
            label={stat.label}
            value={stat.value}
            tone={stat.tone ?? "default"}
          />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Доля неявок — от пришедших и не пришедших; доля отмен — от всех записей на этот месяц. Визит
        по абонементу считается по цене сеанса абонемента.
      </p>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>По услугам</CardTitle>
          </CardHeader>
          <CardContent>
            <Bars rows={report.byService} showMoney={showMoney} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>По направлениям</CardTitle>
          </CardHeader>
          <CardContent>
            <Bars rows={report.byCategory} showMoney={showMoney} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>По специалистам</CardTitle>
          </CardHeader>
          <CardContent>
            <Bars rows={report.bySpecialist} showMoney={showMoney} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Источники обращений за месяц</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2">
          {report.sources.length === 0 && (
            <p className="text-sm text-muted-foreground">Обращений с источником за месяц нет.</p>
          )}
          {report.sources.map((source) => (
            <div key={source.name} className="grid gap-1">
              <div className="flex justify-between text-sm">
                <span className="font-medium">{source.name}</span>
                <span className="tabular-nums text-muted-foreground">{source.count}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.round((source.count / maxSource) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

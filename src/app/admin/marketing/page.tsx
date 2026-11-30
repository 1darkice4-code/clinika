import Link from "next/link";
import { Megaphone } from "lucide-react";
import { CLINIC_SITE_URL } from "@/config/clinic";
import { permissions } from "@/config/permissions";
import { ActionButton } from "@/components/admin/action-button";
import { ChannelForm } from "@/components/admin/channel-form";
import { DataTable, type Column } from "@/components/admin/data-table";
import { ExpenseForm } from "@/components/admin/expense-form";
import { MonthSwitcher } from "@/components/admin/month-switcher";
import { PageHeader } from "@/components/admin/page-header";
import { PromoCodeForm } from "@/components/admin/promo-code-form";
import { UtmBuilder } from "@/components/admin/utm-builder";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { emerald, slate } from "@/domain/crm/status-labels";
import { formatRub } from "@/domain/finance/money";
import { monthKeyOf, parseMonthKey } from "@/domain/finance/period";
import type { ChannelStats } from "@/domain/marketing/channels";
import { loadChannelReport } from "@/domain/marketing/report.service";
import { describePromo } from "@/domain/promo/promo-code";
import { formatClinicDate, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const sitePages = [
  { path: "/", label: "Главная" },
  { path: "/lazernaya-epilyatsiya", label: "Лазерная эпиляция" },
  { path: "/akcii", label: "Акции" },
  { path: "/booking", label: "Онлайн-запись" },
  { path: "/botulinoterapiya", label: "Ботулинотерапия" },
  { path: "/konturnaya-plastika", label: "Контурная пластика" },
  { path: "/konturnaya-plastika/guby", label: "Увеличение губ" },
  { path: "/lechenie-gipergidroza", label: "Лечение гипергидроза" },
  { path: "/dermatolog-kosmetolog", label: "Дерматолог-косметолог" },
  { path: "/prices", label: "Цены" }
];

function percent(value: number | null) {
  if (value === null) return "—";
  return `${value >= 0 ? "+" : ""}${Math.round(value * 100)}%`;
}

export default async function MarketingPage({
  searchParams
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.marketingRead);
  const canWrite = hasPermission(user, permissions.marketingWrite);
  // Деньги (выручка, расход, окупаемость) видит только владелец.
  const canSeeMoney = hasPermission(user, permissions.financeReports);
  const canSpend = canSeeMoney;
  const timezone = await clinicTimezone();
  const now = new Date();
  const month = parseMonthKey((await searchParams).month, monthKeyOf(now, timezone));
  const today = formatDateInTimezone(now, timezone);

  const [report, channels, promoCodes, referrers] = await Promise.all([
    loadChannelReport(month, timezone),
    prisma.marketingChannel.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.promoCode.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: {
            appointments: {
              where: {
                deletedAt: null,
                status: { notIn: ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"] }
              }
            }
          }
        }
      }
    }),
    prisma.client.findMany({
      where: { deletedAt: null, referrals: { some: {} } },
      include: {
        referrals: {
          where: { deletedAt: null },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            createdAt: true,
            _count: { select: { appointments: { where: { status: "COMPLETED" } } } }
          }
        }
      },
      take: 100
    })
  ]);
  referrers.sort((a, b) => b.referrals.length - a.referrals.length);

  const columns: Column<ChannelStats>[] = [
    { key: "name", header: "Канал", className: "font-medium", cell: (row) => row.name },
    {
      key: "leads",
      header: "Заявки",
      align: "right",
      className: "tabular-nums",
      cell: (row) => row.leads
    },
    {
      key: "appointments",
      header: "Записи",
      align: "right",
      className: "tabular-nums",
      cell: (row) => row.appointments
    },
    {
      key: "visits",
      header: "Оказано",
      align: "right",
      className: "tabular-nums",
      cell: (row) => row.completedVisits
    },
    {
      key: "clients",
      header: "Новые клиенты",
      align: "right",
      className: "tabular-nums",
      cell: (row) => row.newClients
    },
    {
      key: "revenue",
      hidden: !canSeeMoney,
      header: "Выручка",
      align: "right",
      className: "tabular-nums",
      cell: (row) => formatRub(row.revenue)
    },
    {
      key: "spend",
      hidden: !canSeeMoney,
      header: "Расход",
      align: "right",
      className: "tabular-nums",
      cell: (row) => formatRub(row.spend)
    },
    {
      key: "cpl",
      hidden: !canSeeMoney,
      header: "Цена заявки",
      align: "right",
      className: "tabular-nums",
      cell: (row) => (row.costPerLead === null ? "—" : formatRub(row.costPerLead))
    },
    {
      key: "cac",
      hidden: !canSeeMoney,
      header: "Цена клиента",
      align: "right",
      className: "tabular-nums",
      cell: (row) => (row.cac === null ? "—" : formatRub(row.cac))
    },
    {
      key: "romi",
      hidden: !canSeeMoney,
      header: "ROMI",
      align: "right",
      className: "tabular-nums",
      cell: (row) => (
        <span className={row.romi !== null && row.romi < 0 ? "text-destructive" : undefined}>
          {percent(row.romi)}
        </span>
      )
    }
  ];
  const totals = report.rows.reduce(
    (sum, row) => ({
      leads: sum.leads + row.leads,
      newClients: sum.newClients + row.newClients,
      revenue: sum.revenue + row.revenue,
      spend: sum.spend + row.spend
    }),
    { leads: 0, newClients: 0, revenue: 0, spend: 0 }
  );

  return (
    <div className="space-y-8">
      <PageHeader
        icon={Megaphone}
        title="Маркетинг"
        description="Откуда приходят клиенты, сколько стоит каждый и окупается ли реклама."
        actions={<MonthSwitcher month={month} basePath="/admin/marketing" />}
      />

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold">Каналы за месяц</h2>
          <p className="text-sm text-muted-foreground">
            Заявок {totals.leads} · новых клиентов {totals.newClients}
            {canSeeMoney &&
              ` · выручка ${formatRub(totals.revenue)} · реклама ${formatRub(totals.spend)}`}
          </p>
        </div>
        <DataTable
          columns={columns}
          rows={report.rows}
          getRowKey={(row) => row.channelId ?? "other"}
          minWidth={1100}
        />
        {canSeeMoney && (
          <p className="text-xs text-muted-foreground">
            Выручка — оплаты за месяц от клиентов, которые впервые пришли из канала. Цена клиента =
            расход ÷ новые клиенты, ROMI = (выручка − расход) ÷ расход.
          </p>
        )}
        {report.unmatchedSources.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Источники без канала:{" "}
            {report.unmatchedSources
              .slice(0, 12)
              .map((item) => `${item.source} (${item.count})`)
              .join(", ")}
            . Добавьте их ключи к нужному каналу ниже.
          </p>
        )}
      </section>

      {canSpend && (
        <Card>
          <CardHeader>
            <CardTitle>Расход на рекламу</CardTitle>
            <CardDescription>
              Попадает в финансы как расход «Реклама» и в отчёт по выбранному каналу.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ExpenseForm
              today={today}
              channels={channels.filter((channel) => channel.isActive)}
              defaultCategory="MARKETING"
              lockCategory
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Ссылки с метками</CardTitle>
          <CardDescription>
            Ставьте такую ссылку в рекламу, посты и QR-коды — запись с неё попадёт в нужный канал.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UtmBuilder
            siteUrl={CLINIC_SITE_URL}
            pages={sitePages}
            channels={channels.flatMap((channel) =>
              channel.sourceKeys
                .filter((key) => !key.includes("."))
                .slice(0, 1)
                .map((key) => ({ name: channel.name, key }))
            )}
          />
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Промокоды</CardTitle>
            <CardDescription>
              Применяются при записи в CRM; лимиты и сроки проверяются автоматически.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            {canWrite && <PromoCodeForm today={today} />}
            <ul className="grid gap-2 text-sm">
              {promoCodes.map((promo) => (
                <li
                  key={promo.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold">{promo.code}</span>
                    <span>{describePromo(promo)}</span>
                    <Badge className={promo.isActive ? emerald : slate}>
                      {promo.isActive ? "Активен" : "Выключен"}
                    </Badge>
                    <span className="text-muted-foreground">
                      использован {promo._count.appointments}
                      {promo.maxUses ? ` из ${promo.maxUses}` : ""}
                      {promo.validTo ? ` · до ${formatClinicDate(promo.validTo, timezone)}` : ""}
                      {promo.onlyNewClients ? " · только новым" : ""}
                    </span>
                    {promo.description && (
                      <span className="text-muted-foreground">· {promo.description}</span>
                    )}
                  </span>
                  {canWrite && (
                    <ActionButton
                      url={`/api/admin/promo-codes/${promo.id}`}
                      method="PATCH"
                      body={{ isActive: !promo.isActive }}
                      variant="ghost"
                    >
                      {promo.isActive ? "Выключить" : "Включить"}
                    </ActionButton>
                  )}
                </li>
              ))}
              {promoCodes.length === 0 && (
                <li className="text-muted-foreground">Промокодов пока нет.</li>
              )}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>«Приведи подругу»</CardTitle>
            <CardDescription>
              Кто кого привёл. Отмечайте рекомендации в карточке клиента.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-3 text-sm">
              {referrers.map((referrer) => (
                <li key={referrer.id} className="rounded-md border p-3">
                  <Link
                    href={`/admin/clients/${referrer.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {referrer.firstName} {referrer.lastName ?? ""}
                  </Link>{" "}
                  <span className="text-muted-foreground">привела {referrer.referrals.length}</span>
                  <ul className="mt-2 grid gap-1">
                    {referrer.referrals.map((friend) => (
                      <li key={friend.id} className="flex flex-wrap justify-between gap-2">
                        <Link href={`/admin/clients/${friend.id}`} className="hover:underline">
                          {friend.firstName} {friend.lastName ?? ""}
                        </Link>
                        <span className="text-muted-foreground">
                          {friend._count.appointments > 0
                            ? `пришла, визитов ${friend._count.appointments}`
                            : "ещё не была"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
              {referrers.length === 0 && (
                <li className="text-muted-foreground">
                  Пока никого. Укажите «Кто порекомендовал» в карточке нового клиента.
                </li>
              )}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Каналы</CardTitle>
          <CardDescription>
            Ключи сопоставляют источник заявки (utm_source или сайт-реферер) с каналом.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {channels.map((channel) => (
            <details key={channel.id} className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm">
                <span className="font-medium">{channel.name}</span>
                <span className="ml-2 text-muted-foreground">
                  {channel.sourceKeys.join(", ") || "без ключей"}
                </span>
                {!channel.isActive && <span className="ml-2 text-muted-foreground">· скрыт</span>}
              </summary>
              {canWrite && (
                <div className="mt-3">
                  <ChannelForm
                    channel={{
                      id: channel.id,
                      name: channel.name,
                      sourceKeys: channel.sourceKeys,
                      isActive: channel.isActive,
                      sortOrder: channel.sortOrder
                    }}
                  />
                </div>
              )}
            </details>
          ))}
          {canWrite && (
            <div className="rounded-md border border-dashed p-3">
              <p className="mb-3 text-sm font-medium">Новый канал</p>
              <ChannelForm />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

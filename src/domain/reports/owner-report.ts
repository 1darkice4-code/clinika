import type { PaymentMethod } from "@prisma/client/index";
import { loadLaserLoad } from "@/domain/analytics/laser-load";
import { isoWeekday } from "@/domain/analytics/utilization";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/domain/booking/overlap";
import { paymentMethodLabels } from "@/domain/crm/finance-labels";
import { loadDebts } from "@/domain/finance/debts";
import { isRevenuePayment } from "@/domain/finance/gift-certificate";
import { formatRub, netPaid, profitAndLoss, totalsByMethod } from "@/domain/finance/money";
import { dayRange } from "@/domain/finance/period";
import { matchChannel } from "@/domain/marketing/channels";
import { localHour } from "@/domain/messenger/bot-messages";
import {
  claimNotification,
  markNotificationFailed,
  markNotificationSent
} from "@/domain/notification/dedupe";
import { sendTelegramMessage } from "@/domain/notification/telegram.service";
import { loadRetention } from "@/domain/retention/retention.service";
import { decryptSecret } from "@/lib/crypto";
import { addDaysToDateKey, formatDateInTimezone } from "@/lib/date-time";
import { ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

/**
 * Отчёт владельцу в Telegram через бота уведомлений. Чат отдельный от администраторского:
 * в отчёте выручка, расходы и прибыль. Ежедневный — в 21:00 по времени клиники за день,
 * еженедельный — в понедельник с 9:00 за прошлую неделю. Повтор исключает ключ в журнале.
 */
export const DAILY_REPORT_HOUR = 21;
export const WEEKLY_REPORT_HOUR = 9;

export type DailyReportData = {
  dateLabel: string;
  completed: number;
  noShows: number;
  cancelled: number;
  revenue: number;
  byMethod: { label: string; amount: number }[];
  debt: number;
  debtVisits: number;
  newLeads: number;
  newClients: number;
  tomorrow: number;
  /** Доля записанного времени лазера на 7 дней вперёд, 0…1. */
  laserLoad: number | null;
};

export type WeeklyReportData = {
  rangeLabel: string;
  revenue: number;
  previousRevenue: number;
  expenses: number;
  profit: number;
  completed: number;
  noShows: number;
  newClients: number;
  byChannel: { name: string; count: number }[];
  packagesSold: number;
  packagesAmount: number;
  courseDue: number;
};

function dayLabel(dateKey: string, options: Intl.DateTimeFormatOptions) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", { ...options, timeZone: "UTC" }).format(
    new Date(Date.UTC(year!, month! - 1, day!))
  );
}

/** «23–29 ноября» или «30 ноября — 6 декабря». */
export function weekRangeLabel(weekStart: string): string {
  const weekEnd = addDaysToDateKey(weekStart, 6);
  if (weekStart.slice(0, 7) === weekEnd.slice(0, 7)) {
    return `${Number(weekStart.slice(8))}–${dayLabel(weekEnd, { day: "numeric", month: "long" })}`;
  }
  return `${dayLabel(weekStart, { day: "numeric", month: "long" })} — ${dayLabel(weekEnd, { day: "numeric", month: "long" })}`;
}

export function dailyReportText(data: DailyReportData): string {
  const methods = data.byMethod.length
    ? ` (${data.byMethod.map((item) => `${item.label.toLowerCase()} ${formatRub(item.amount)}`).join(", ")})`
    : "";
  return [
    `«Сияние» — итоги дня, ${data.dateLabel}`,
    "",
    `Визиты: оказано ${data.completed}, неявки ${data.noShows}, отмены ${data.cancelled}`,
    `Выручка: ${formatRub(data.revenue)}${methods}`,
    `Долги за визиты: ${data.debtVisits ? `${formatRub(data.debt)} (визитов: ${data.debtVisits})` : "нет"}`,
    `Новые заявки: ${data.newLeads} · новые клиенты: ${data.newClients}`,
    `Записей на завтра: ${data.tomorrow}`,
    ...(data.laserLoad === null
      ? []
      : [`Загрузка лазера на 7 дней: ${Math.round(data.laserLoad * 100)}%`])
  ].join("\n");
}

export function weeklyReportText(data: WeeklyReportData): string {
  const change =
    data.previousRevenue > 0
      ? Math.round(((data.revenue - data.previousRevenue) / data.previousRevenue) * 100)
      : null;
  const channels = data.byChannel.length
    ? ` (${data.byChannel.map((item) => `${item.name} ${item.count}`).join(", ")})`
    : "";
  return [
    `«Сияние» — неделя ${data.rangeLabel}`,
    "",
    `Выручка: ${formatRub(data.revenue)}${
      change === null ? "" : ` (${change >= 0 ? "+" : "−"}${Math.abs(change)}% к прошлой неделе)`
    }`,
    `Расходы: ${formatRub(data.expenses)} · прибыль: ${formatRub(data.profit)}`,
    `Визитов оказано: ${data.completed}, неявок: ${data.noShows}`,
    `Новые клиенты: ${data.newClients}${channels}`,
    `Абонементов продано: ${data.packagesSold}${data.packagesSold ? ` на ${formatRub(data.packagesAmount)}` : ""}`,
    `Пора позвать на следующий сеанс: ${data.courseDue}`
  ].join("\n");
}

function countStatuses(rows: { status: string; _count: number }[]) {
  const count = (statuses: string[]) =>
    rows.filter((row) => statuses.includes(row.status)).reduce((sum, row) => sum + row._count, 0);
  return {
    completed: count(["COMPLETED"]),
    noShows: count(["NO_SHOW"]),
    cancelled: count(["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"])
  };
}

export async function loadDailyReport(dateKey: string, timezone: string): Promise<DailyReportData> {
  const range = dayRange(dateKey, timezone);
  const tomorrow = dayRange(addDaysToDateKey(dateKey, 1), timezone);
  const inDay = { gte: range.startUtc, lt: range.endUtc };
  const [visits, payments, debts, newLeads, newClients, tomorrowCount, load] = await Promise.all([
    prisma.appointment.groupBy({
      by: ["status"],
      where: { deletedAt: null, startsAtUtc: inDay },
      _count: true
    }),
    prisma.payment.findMany({ where: { paidAt: inDay } }),
    loadDebts(180),
    prisma.lead.count({ where: { createdAt: inDay } }),
    prisma.client.count({ where: { deletedAt: null, createdAt: inDay } }),
    prisma.appointment.count({
      where: {
        deletedAt: null,
        status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
        startsAtUtc: { gte: tomorrow.startUtc, lt: tomorrow.endUtc }
      }
    }),
    loadLaserLoad(timezone, addDaysToDateKey(dateKey, 1))
  ]);
  const revenuePayments = payments.filter(isRevenuePayment);
  const totals = totalsByMethod(revenuePayments);
  return {
    dateLabel: dayLabel(dateKey, { day: "numeric", month: "long", weekday: "short" }),
    ...countStatuses(visits),
    revenue: netPaid(revenuePayments),
    byMethod: (Object.keys(totals) as PaymentMethod[])
      .filter((method) => totals[method] !== 0)
      .map((method) => ({ label: paymentMethodLabels[method], amount: totals[method] })),
    debt: debts.reduce((sum, item) => sum + item.balance.due, 0),
    debtVisits: debts.length,
    newLeads,
    newClients,
    tomorrow: tomorrowCount,
    laserLoad: load?.load ?? null
  };
}

/** Неделя с понедельника `weekStart` (включительно) по воскресенье. */
export async function loadWeeklyReport(
  weekStart: string,
  timezone: string,
  now: Date = new Date()
): Promise<WeeklyReportData> {
  const start = dayRange(weekStart, timezone).startUtc;
  const end = dayRange(addDaysToDateKey(weekStart, 6), timezone).endUtc;
  const previousStart = dayRange(addDaysToDateKey(weekStart, -7), timezone).startUtc;
  const inWeek = { gte: start, lt: end };
  const [payments, previousPayments, expenses, visits, clients, channels, packages, retention] =
    await Promise.all([
      prisma.payment.findMany({ where: { paidAt: inWeek } }),
      prisma.payment.findMany({ where: { paidAt: { gte: previousStart, lt: start } } }),
      prisma.expense.findMany({ where: { spentAt: inWeek } }),
      prisma.appointment.groupBy({
        by: ["status"],
        where: { deletedAt: null, startsAtUtc: inWeek },
        _count: true
      }),
      prisma.client.findMany({
        where: { deletedAt: null, createdAt: inWeek },
        select: { firstAttribution: { select: { source: true } } }
      }),
      prisma.marketingChannel.findMany({ select: { id: true, name: true, sourceKeys: true } }),
      prisma.clientPackage.findMany({
        where: { purchasedAt: inWeek, status: { not: "CANCELLED" } },
        select: { price: true }
      }),
      loadRetention(timezone, now)
    ]);
  const pnl = profitAndLoss({ payments: payments.filter(isRevenuePayment), expenses });
  const byChannel = new Map<string, number>();
  for (const client of clients) {
    const name = matchChannel(client.firstAttribution?.source, channels)?.name ?? "другое";
    byChannel.set(name, (byChannel.get(name) ?? 0) + 1);
  }
  const { completed, noShows } = countStatuses(visits);
  return {
    rangeLabel: weekRangeLabel(weekStart),
    revenue: pnl.net,
    previousRevenue: netPaid(previousPayments.filter(isRevenuePayment)),
    expenses: pnl.expenses,
    profit: pnl.profit,
    completed,
    noShows,
    newClients: clients.length,
    byChannel: [...byChannel.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    packagesSold: packages.length,
    packagesAmount: packages.reduce((sum, item) => sum + item.price, 0),
    courseDue: retention.courseDue.filter((item) => item.daysOverdue >= 0).length
  };
}

type ReportSettings = {
  timezone: string;
  ownerReportChatId: string | null;
  telegramBotTokenEncrypted: string | null;
  ownerDailyReportEnabled: boolean;
  ownerWeeklyReportEnabled: boolean;
};

async function sendOnce(
  settings: ReportSettings,
  dedupeKey: string,
  eventType: string,
  buildText: () => Promise<string>
): Promise<boolean> {
  const existing = await prisma.notification.findUnique({ where: { dedupeKey } });
  if (existing && existing.status !== "FAILED") return false;
  const text = await buildText();
  const claimed = await claimNotification(dedupeKey, {
    channel: "TELEGRAM",
    eventType,
    text,
    recipient: "owner"
  });
  if (!claimed) return false;
  try {
    await sendTelegramMessage({
      token: decryptSecret(settings.telegramBotTokenEncrypted!),
      chatId: settings.ownerReportChatId!,
      text
    });
    await markNotificationSent(claimed.id);
    return true;
  } catch (error) {
    await markNotificationFailed(claimed.id, error);
    return false;
  }
}

export async function runOwnerReports(now: Date = new Date()) {
  const settings = await prisma.clinicSettings.findFirst();
  if (!settings?.ownerReportChatId || !settings.telegramBotTokenEncrypted) {
    return { daily: false, weekly: false, skipped: "not-configured" as const };
  }
  const timezone = settings.timezone;
  const today = formatDateInTimezone(now, timezone);
  const hour = localHour(now, timezone);
  const daily =
    settings.ownerDailyReportEnabled && hour >= DAILY_REPORT_HOUR
      ? await sendOnce(settings, `owner-report:daily:${today}`, "owner.daily_report", async () =>
          dailyReportText(await loadDailyReport(today, timezone))
        )
      : false;
  const weekStart = addDaysToDateKey(today, -7);
  const weekly =
    settings.ownerWeeklyReportEnabled && isoWeekday(today) === 1 && hour >= WEEKLY_REPORT_HOUR
      ? await sendOnce(
          settings,
          `owner-report:weekly:${weekStart}`,
          "owner.weekly_report",
          async () => weeklyReportText(await loadWeeklyReport(weekStart, timezone, now))
        )
      : false;
  return { daily, weekly };
}

/** Кнопка «Отправить тест»: итоги сегодняшнего дня сразу, без отметки в журнале. */
export async function sendOwnerReportTest(now: Date = new Date()) {
  const settings = await prisma.clinicSettings.findFirst();
  if (!settings?.telegramBotTokenEncrypted) {
    throw new ValidationError("Сначала укажите токен Telegram-бота в разделе уведомлений выше");
  }
  if (!settings.ownerReportChatId) throw new ValidationError("Укажите Chat ID владельца");
  const today = formatDateInTimezone(now, settings.timezone);
  const text = dailyReportText(await loadDailyReport(today, settings.timezone));
  await sendTelegramMessage({
    token: decryptSecret(settings.telegramBotTokenEncrypted),
    chatId: settings.ownerReportChatId,
    text: `Тест отчёта\n\n${text}`
  });
  return text;
}

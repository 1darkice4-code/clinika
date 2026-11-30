import { buildChannelReport } from "@/domain/marketing/channels";
import { monthRange } from "@/domain/finance/period";
import { prisma } from "@/lib/prisma";

/** Отчёт по каналам за месяц: выручка считается по первому источнику клиента (first touch). */
export async function loadChannelReport(month: string, timezone: string) {
  const { startUtc, endUtc } = monthRange(month, timezone);
  const inMonth = { gte: startUtc, lt: endUtc };
  const [channels, leads, appointments, newClients, payments, spend] = await Promise.all([
    prisma.marketingChannel.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.lead.findMany({ where: { createdAt: inMonth }, select: { source: true } }),
    prisma.appointment.findMany({
      where: { createdAt: inMonth, deletedAt: null },
      select: { source: true, status: true }
    }),
    prisma.client.findMany({
      where: { createdAt: inMonth, deletedAt: null },
      select: { firstAttribution: { select: { source: true } } }
    }),
    prisma.payment.findMany({
      // Погашения сертификатом — не новые деньги: продажа сертификата уже посчитана.
      where: { paidAt: inMonth, voidedAt: null, method: { not: "CERTIFICATE" } },
      select: {
        kind: true,
        amount: true,
        client: { select: { firstAttribution: { select: { source: true } } } }
      }
    }),
    prisma.expense.findMany({
      where: { spentAt: inMonth, category: "MARKETING" },
      select: { channelId: true, amount: true }
    })
  ]);

  return buildChannelReport({
    channels: channels.map((channel) => ({
      id: channel.id,
      name: channel.name,
      sourceKeys: channel.sourceKeys
    })),
    leads,
    appointments,
    newClients: newClients.map((client) => ({ source: client.firstAttribution?.source ?? null })),
    revenue: payments.map((payment) => ({
      source: payment.client.firstAttribution?.source ?? null,
      amount: payment.kind === "REFUND" ? -payment.amount : payment.amount
    })),
    spend
  });
}

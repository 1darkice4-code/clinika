import Papa from "papaparse";
import { expenseCategoryLabels, paymentMethodLabels } from "@/domain/crm/finance-labels";
import { appointmentStatusLabels } from "@/domain/crm/status-labels";
import { appointmentBalance } from "@/domain/finance/money";
import { dayRange } from "@/domain/finance/period";
import { formatClinicDate, formatClinicDateTime } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

/**
 * Выгрузки для бухгалтера: оплаты и возвраты, расходы, оказанные и отменённые визиты за период.
 * CSV с разделителем «;» и BOM — так его без настроек открывает русский Excel.
 */
export const ACCOUNTANT_EXPORTS = ["payments", "expenses", "visits"] as const;
export type AccountantExport = (typeof ACCOUNTANT_EXPORTS)[number];

export const accountantExportLabels: Record<AccountantExport, string> = {
  payments: "Оплаты и возвраты",
  expenses: "Расходы",
  visits: "Визиты"
};

export function toExcelCsv(
  rows: Record<string, string | number>[],
  columns: readonly string[]
): string {
  return (
    "﻿" +
    Papa.unparse(
      { fields: [...columns], data: rows.map((row) => columns.map((key) => row[key] ?? "")) },
      { delimiter: ";" }
    )
  );
}

const money = (value: number) => (value / 1).toFixed(0);

function paymentBasis(payment: {
  method: string;
  appointment: { publicNumber: string; service: { name: string } } | null;
  package: { title: string } | null;
  giftCertificate: { number: string } | null;
}): string {
  const certificate = payment.giftCertificate?.number;
  // Продажа сертификата — выручка; оплата сертификатом — погашение, деньги получены при продаже.
  if (certificate && payment.method !== "CERTIFICATE") return `Продажа сертификата ${certificate}`;
  const redeemed = certificate ? ` (сертификатом ${certificate})` : "";
  if (payment.appointment) {
    return `Запись ${payment.appointment.publicNumber}: ${payment.appointment.service.name}${redeemed}`;
  }
  if (payment.package) return `Абонемент: ${payment.package.title}${redeemed}`;
  return `Аванс${redeemed}`;
}

export async function buildAccountantExport(
  type: AccountantExport,
  from: string,
  to: string,
  timezone: string
): Promise<{ filename: string; csv: string }> {
  const range = { gte: dayRange(from, timezone).startUtc, lt: dayRange(to, timezone).endUtc };
  const suffix = `${from}_${to}`;

  if (type === "payments") {
    const payments = await prisma.payment.findMany({
      where: { paidAt: range },
      orderBy: { paidAt: "asc" },
      include: {
        client: { select: { firstName: true, lastName: true, phone: true } },
        appointment: { select: { publicNumber: true, service: { select: { name: true } } } },
        package: { select: { title: true } },
        giftCertificate: { select: { number: true } }
      }
    });
    const columns = [
      "Дата",
      "Клиент",
      "Телефон",
      "Основание",
      "Вид",
      "Способ",
      "Сумма",
      "Отменён",
      "Комментарий"
    ];
    const rows = payments.map((payment) => ({
      Дата: formatClinicDateTime(payment.paidAt, timezone),
      Клиент: [payment.client.lastName, payment.client.firstName].filter(Boolean).join(" "),
      Телефон: payment.client.phone,
      Основание: paymentBasis(payment),
      Вид: payment.kind === "REFUND" ? "Возврат" : "Оплата",
      Способ: paymentMethodLabels[payment.method],
      Сумма: money(payment.kind === "REFUND" ? -payment.amount : payment.amount),
      Отменён: payment.voidedAt ? `да: ${payment.voidReason ?? ""}` : "",
      Комментарий: payment.comment ?? ""
    }));
    return { filename: `oplaty_${suffix}.csv`, csv: toExcelCsv(rows, columns) };
  }

  if (type === "expenses") {
    const expenses = await prisma.expense.findMany({
      where: { spentAt: range },
      orderBy: { spentAt: "asc" },
      include: { channel: { select: { name: true } } }
    });
    const columns = ["Дата", "Статья", "Сумма", "Описание", "Канал рекламы"];
    const rows = expenses.map((expense) => ({
      Дата: formatClinicDate(expense.spentAt, timezone),
      Статья: expenseCategoryLabels[expense.category],
      Сумма: money(expense.amount),
      Описание: expense.description ?? "",
      "Канал рекламы": expense.channel?.name ?? ""
    }));
    return { filename: `rashody_${suffix}.csv`, csv: toExcelCsv(rows, columns) };
  }

  const visits = await prisma.appointment.findMany({
    where: { deletedAt: null, startsAtUtc: range },
    orderBy: { startsAtUtc: "asc" },
    include: {
      client: { select: { firstName: true, lastName: true } },
      service: { select: { name: true } },
      specialist: { select: { firstName: true, lastName: true } },
      payments: true,
      packageUsage: { select: { id: true } }
    }
  });
  const columns = [
    "Дата",
    "Номер",
    "Клиент",
    "Услуга",
    "Исполнитель",
    "Статус",
    "Цена",
    "Скидка",
    "К оплате",
    "Оплачено",
    "Долг",
    "Абонемент"
  ];
  const rows = visits.map((visit) => {
    const balance = appointmentBalance({
      priceAtBooking: visit.priceAtBooking,
      discountAmount: visit.discountAmount,
      coveredByPackage: Boolean(visit.packageUsage),
      payments: visit.payments
    });
    return {
      Дата: formatClinicDateTime(visit.startsAtUtc, timezone),
      Номер: visit.publicNumber,
      Клиент: [visit.client.lastName, visit.client.firstName].filter(Boolean).join(" "),
      Услуга: visit.service.name,
      Исполнитель: visit.specialist
        ? `${visit.specialist.firstName} ${visit.specialist.lastName}`
        : "",
      Статус: appointmentStatusLabels[visit.status],
      Цена: money(visit.priceAtBooking ?? 0),
      Скидка: money(visit.discountAmount),
      "К оплате": money(balance.charge),
      Оплачено: money(balance.paid),
      Долг: visit.status === "COMPLETED" ? money(Math.max(0, balance.due)) : "",
      Абонемент: visit.packageUsage ? "да" : ""
    };
  });
  return { filename: `vizity_${suffix}.csv`, csv: toExcelCsv(rows, columns) };
}

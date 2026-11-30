import Link from "next/link";
import { Gift } from "lucide-react";
import { permissions } from "@/config/permissions";
import { ActionButton } from "@/components/admin/action-button";
import { DataTable, type Column } from "@/components/admin/data-table";
import { PageHeader } from "@/components/admin/page-header";
import { SellCertificateForm } from "@/components/admin/sell-certificate-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import {
  certificateBalance,
  certificateState,
  certificateStateLabels,
  type CertificateState
} from "@/domain/finance/gift-certificate";
import { formatRub } from "@/domain/finance/money";
import { addDaysToDateKey, formatClinicDate, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const stateClasses: Record<CertificateState, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-800",
  USED: "border-slate-200 bg-slate-50 text-slate-700",
  EXPIRED: "border-amber-200 bg-amber-50 text-amber-800",
  CANCELLED: "border-rose-200 bg-rose-50 text-rose-800"
};

export default async function CertificatesPage() {
  const user = await getCurrentUser();
  assertPermission(user, permissions.financeRead);
  const canWrite = hasPermission(user, permissions.financeWrite);
  const timezone = await clinicTimezone();
  const today = formatDateInTimezone(new Date(), timezone);
  const now = new Date();

  const certificates = await prisma.giftCertificate.findMany({
    orderBy: { soldAt: "desc" },
    take: 200,
    include: {
      buyer: { select: { id: true, firstName: true, lastName: true } },
      payments: {
        select: { kind: true, method: true, amount: true, voidedAt: true, appointmentId: true }
      }
    }
  });
  const rows = certificates.map((certificate) => {
    const balance = certificateBalance(certificate.amount, certificate.payments);
    return {
      certificate,
      balance,
      state: certificateState(certificate, balance, now),
      redeemed: certificate.payments.some(
        (payment) => payment.method === "CERTIFICATE" && !payment.voidedAt
      )
    };
  });
  type Row = (typeof rows)[number];
  const activeTotal = rows
    .filter((row) => row.state === "ACTIVE")
    .reduce((sum, row) => sum + row.balance, 0);

  const columns: Column<Row>[] = [
    {
      key: "number",
      header: "Номер",
      className: "font-medium tabular-nums",
      cell: ({ certificate }) => certificate.number
    },
    {
      key: "amount",
      header: "Номинал",
      align: "right",
      className: "tabular-nums",
      cell: ({ certificate }) => formatRub(certificate.amount)
    },
    {
      key: "balance",
      header: "Остаток",
      align: "right",
      className: "tabular-nums",
      cell: ({ balance }) => formatRub(Math.max(0, balance))
    },
    {
      key: "state",
      header: "Статус",
      cell: ({ state }) => (
        <Badge className={stateClasses[state]}>{certificateStateLabels[state]}</Badge>
      )
    },
    {
      key: "buyer",
      header: "Покупатель",
      cell: ({ certificate }) => (
        <Link
          href={`/admin/clients/${certificate.buyer.id}`}
          className="text-primary hover:underline"
        >
          {[certificate.buyer.lastName, certificate.buyer.firstName].filter(Boolean).join(" ")}
        </Link>
      )
    },
    {
      key: "recipient",
      header: "Кому",
      cell: ({ certificate }) => certificate.recipientName ?? "—"
    },
    {
      key: "dates",
      header: "Продан / до",
      className: "whitespace-nowrap tabular-nums",
      cell: ({ certificate }) =>
        `${formatClinicDate(certificate.soldAt, timezone)} — ${formatClinicDate(certificate.expiresAt, timezone)}`
    },
    {
      key: "actions",
      header: "",
      hidden: !canWrite,
      cell: ({ certificate, state, redeemed }) =>
        state === "ACTIVE" && !redeemed ? (
          <ActionButton
            url={`/api/admin/certificates/${certificate.id}`}
            method="DELETE"
            reasonPrompt="Причина отмены (деньги вернули покупателю?)"
          >
            Отменить
          </ActionButton>
        ) : null
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Gift}
        title="Подарочные сертификаты"
        description={`Действующих сертификатов на ${formatRub(activeTotal)}. Оплата визита сертификатом — способ «Сертификат» в карточке записи, с номером.`}
      />
      {canWrite && (
        <Card>
          <CardHeader>
            <CardTitle>Продать сертификат</CardTitle>
          </CardHeader>
          <CardContent>
            <SellCertificateForm defaultExpiresOn={addDaysToDateKey(today, 365)} today={today} />
          </CardContent>
        </Card>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Сертификатов пока нет.</p>
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          getRowKey={({ certificate }) => certificate.id}
          minWidth={1000}
        />
      )}
      <p className="text-sm text-muted-foreground">
        Продажа сертификата — выручка дня продажи. Оплата визита сертификатом закрывает долг по
        визиту, но в выручку не входит, чтобы деньги не посчитались дважды.
      </p>
    </div>
  );
}

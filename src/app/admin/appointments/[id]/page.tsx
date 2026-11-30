import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock } from "lucide-react";
import { permissions } from "@/config/permissions";
import { ActionButton } from "@/components/admin/action-button";
import { AppointmentControls } from "@/components/admin/appointment-controls";
import { AppointmentEditor } from "@/components/admin/appointment-editor";
import { ContactActions } from "@/components/admin/contact-actions";
import { PackageUseControl } from "@/components/admin/package-use-control";
import { PageHeader } from "@/components/admin/page-header";
import { PaymentForm } from "@/components/admin/payment-form";
import { StockMovementForm } from "@/components/admin/inventory-forms";
import { AppointmentDocuments } from "@/components/admin/appointment-documents";
import { ProtocolForm } from "@/components/admin/protocol-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { performerLabel } from "@/domain/appointment/appointment-labels";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, canAccessSpecialistScopedResource, hasPermission } from "@/domain/auth/rbac";
import {
  MEDICAL_DOCUMENT_KINDS,
  medicalDocumentLabels,
  suggestedConsentKind
} from "@/domain/legal/medical-documents";
import {
  paymentKindLabels,
  paymentMethodLabels,
  paymentStateClasses,
  paymentStateLabels
} from "@/domain/crm/finance-labels";
import { appointmentStatusClasses, appointmentStatusLabels } from "@/domain/crm/status-labels";
import { appointmentBalance, formatRub } from "@/domain/finance/money";
import { packageRemaining, packageState } from "@/domain/package/client-package";
import { describePromo } from "@/domain/promo/promo-code";
import { parseProtocolParameters } from "@/domain/inventory/inventory.schemas";
import {
  parseReviewLinks,
  reviewRequestText,
  visitReminderText
} from "@/domain/retention/messages";
import { formatClinicDate, formatClinicDateTime, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

export default async function AppointmentDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.appointmentsRead);
  const canWrite = hasPermission(user, permissions.appointmentsWrite);
  const canReadFinance = hasPermission(user, permissions.financeRead);
  const canWriteFinance = hasPermission(user, permissions.financeWrite);
  const canReadProtocol = hasPermission(user, permissions.protocolsRead);
  const canWriteInventory = hasPermission(user, permissions.inventoryWrite);

  const { id } = await params;
  const appointment = await prisma.appointment.findFirst({
    where: { id, deletedAt: null },
    include: {
      client: true,
      service: { include: { category: true } },
      specialist: true,
      resource: {
        include: {
          operators: {
            where: { isActive: true, specialist: { isActive: true, deletedAt: null } },
            include: { specialist: { select: { id: true, firstName: true, lastName: true } } }
          }
        }
      },
      promoCode: true,
      lead: true,
      payments: { orderBy: { paidAt: "desc" } },
      packageUsage: { include: { package: { include: { _count: { select: { usages: true } } } } } },
      statusHistory: {
        orderBy: { createdAt: "desc" },
        include: { changedByUser: { select: { name: true } } }
      },
      protocol: true,
      signedDocuments: { orderBy: { signedAt: "desc" } },
      stockMovements: {
        orderBy: { createdAt: "desc" },
        include: { item: { select: { name: true, unit: true } } }
      }
    }
  });
  if (!appointment) notFound();
  if (
    !canWrite &&
    user?.roles.includes("SPECIALIST") &&
    appointment.specialistId !== user.specialistId
  ) {
    notFound();
  }

  const [settings, clientPackages, inventoryItems, advances] = await Promise.all([
    prisma.clinicSettings.findFirst({ select: { timezone: true, reviewLinksJson: true } }),
    prisma.clientPackage.findMany({
      where: { clientId: appointment.clientId, serviceId: appointment.serviceId, status: "ACTIVE" },
      include: { _count: { select: { usages: true } } },
      orderBy: { purchasedAt: "asc" }
    }),
    canWriteInventory
      ? prisma.inventoryItem.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, unit: true }
        })
      : Promise.resolve([]),
    // Авансы клиента: оплаты без записи и абонемента, которые можно зачесть в этот визит.
    canWriteFinance
      ? prisma.payment.findMany({
          where: {
            clientId: appointment.clientId,
            appointmentId: null,
            packageId: null,
            // Оплата за сертификат — не аванс; оплата сертификатом без визита — аванс.
            OR: [{ giftCertificateId: null }, { method: "CERTIFICATE" }],
            kind: "PAYMENT",
            voidedAt: null
          },
          orderBy: { paidAt: "asc" }
        })
      : Promise.resolve([])
  ]);
  const timezone = settings?.timezone ?? appointment.clinicTimezone;
  const now = new Date();
  const balance = appointmentBalance({
    priceAtBooking: appointment.priceAtBooking,
    discountAmount: appointment.discountAmount,
    coveredByPackage: Boolean(appointment.packageUsage),
    payments: appointment.payments
  });
  const usablePackages = clientPackages
    .filter(
      (item) =>
        packageState({
          status: item.status,
          totalSessions: item.totalSessions,
          usedSessions: item._count.usages,
          expiresAt: item.expiresAt,
          now
        }) === "ACTIVE"
    )
    .map((item) => ({
      id: item.id,
      title: item.title,
      remaining: packageRemaining(item.totalSessions, item._count.usages)
    }));
  const clientName = `${appointment.client.firstName} ${appointment.client.lastName ?? ""}`.trim();
  const when = formatClinicDateTime(appointment.startsAtUtc, timezone);
  const isPast = appointment.status === "COMPLETED";
  const messageText = isPast
    ? reviewRequestText(appointment.client.firstName, parseReviewLinks(settings?.reviewLinksJson))
    : visitReminderText(appointment.client.firstName, appointment.service.name, when);
  const canWriteProtocol =
    Boolean(user) &&
    hasPermission(user, permissions.protocolsWrite) &&
    canAccessSpecialistScopedResource(user!, appointment.specialistId ?? "");
  // Договор и подходящее услуге согласие; остальные согласия — если уже подписаны.
  const consent = suggestedConsentKind({
    slug: appointment.service.slug,
    requiresResourceId: appointment.service.requiresResourceId,
    categorySlug: appointment.service.category?.slug
  });
  const documentKinds = MEDICAL_DOCUMENT_KINDS.filter(
    (kind) =>
      kind === "contract" ||
      kind === consent ||
      appointment.signedDocuments.some((item) => item.kind === kind)
  );
  const operatorOptions = appointment.resource?.operators.map((operator) => ({
    id: operator.specialistId,
    label: `${operator.specialist.firstName} ${operator.specialist.lastName}`
  }));

  return (
    <div className="space-y-6">
      <Link
        href="/admin/appointments"
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />К записям
      </Link>
      <PageHeader
        icon={CalendarClock}
        eyebrow={`Запись ${appointment.publicNumber}`}
        title={appointment.service.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge className={appointmentStatusClasses[appointment.status]}>
              {appointmentStatusLabels[appointment.status]}
            </Badge>
            <span>{when}</span>
            {canReadFinance && (
              <Badge className={paymentStateClasses[balance.state]}>
                {paymentStateLabels[balance.state]}
              </Badge>
            )}
          </span>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="self-start xl:col-span-2">
          <CardHeader>
            <CardTitle>Визит</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Клиент</dt>
                <dd className="mt-1 font-medium">
                  <Link
                    href={`/admin/clients/${appointment.clientId}`}
                    className="text-primary hover:underline"
                  >
                    {clientName}
                  </Link>
                  <span className="ml-2 text-muted-foreground">{appointment.client.phone}</span>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Исполнитель</dt>
                <dd className="mt-1 font-medium">{performerLabel(appointment)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Категория</dt>
                <dd className="mt-1 font-medium">{appointment.service.category.name}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Источник</dt>
                <dd className="mt-1 font-medium">
                  {appointment.source ?? "—"} ·{" "}
                  {appointment.creationMethod === "ADMIN" ? "записали в CRM" : "с сайта"}
                </dd>
              </div>
              {appointment.lead && (
                <div>
                  <dt className="text-muted-foreground">Заявка</dt>
                  <dd className="mt-1 font-medium">№{appointment.lead.publicNumber}</dd>
                </div>
              )}
              {appointment.clientComment && (
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">Комментарий клиента</dt>
                  <dd className="mt-1">{appointment.clientComment}</dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>

        <div className="grid content-start gap-6">
          {canWrite && (
            <Card>
              <CardHeader>
                <CardTitle>Статус и перенос</CardTitle>
              </CardHeader>
              <CardContent>
                <AppointmentControls
                  appointmentId={appointment.id}
                  currentStatus={appointment.status}
                  startsAtUtc={appointment.startsAtUtc.toISOString()}
                  timezone={appointment.clinicTimezone}
                  operatorOptions={appointment.resourceId ? (operatorOptions ?? []) : undefined}
                  currentOperatorId={appointment.specialistId}
                />
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Связаться</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <p className="whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-muted-foreground">
                {messageText}
              </p>
              <ContactActions phone={appointment.client.phone} text={messageText} />
              {canWrite && (
                <div className="flex flex-wrap gap-2">
                  {isPast ? (
                    <ActionButton
                      url={`/api/admin/appointments/${appointment.id}`}
                      method="PATCH"
                      body={{ reviewRequested: !appointment.reviewRequestedAt }}
                    >
                      {appointment.reviewRequestedAt
                        ? "Отзыв уже просили ✓"
                        : "Отметить: попросили отзыв"}
                    </ActionButton>
                  ) : (
                    <ActionButton
                      url={`/api/admin/appointments/${appointment.id}`}
                      method="PATCH"
                      body={{ reminderSent: !appointment.reminderSentAt }}
                    >
                      {appointment.reminderSentAt ? "Напомнили ✓" : "Отметить: напомнили"}
                    </ActionButton>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Документы</CardTitle>
            </CardHeader>
            <CardContent>
              <AppointmentDocuments
                appointmentId={appointment.id}
                canWrite={canWrite}
                rows={documentKinds.map((kind) => {
                  const signed = appointment.signedDocuments.find((item) => item.kind === kind);
                  return {
                    kind,
                    label: medicalDocumentLabels[kind],
                    signedId: signed?.id ?? null,
                    signedOn: signed ? formatClinicDate(signed.signedAt, timezone) : null
                  };
                })}
              />
            </CardContent>
          </Card>
        </div>
      </div>

      {canReadFinance && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Оплата</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <dt className="text-muted-foreground">Цена</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {appointment.priceAtBooking === null
                      ? "—"
                      : formatRub(appointment.priceAtBooking)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Скидка</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {formatRub(appointment.discountAmount)}
                    {appointment.promoCode && (
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        {appointment.promoCode.code} {describePromo(appointment.promoCode)}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Оплачено</dt>
                  <dd className="mt-1 font-semibold tabular-nums">{formatRub(balance.paid)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {balance.due < 0 ? "Переплата" : "К оплате"}
                  </dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {formatRub(Math.abs(balance.due))}
                  </dd>
                </div>
              </dl>

              {appointment.packageUsage ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
                  <span>
                    Оплачено абонементом:{" "}
                    <span className="font-medium">{appointment.packageUsage.package.title}</span>{" "}
                    (использовано {appointment.packageUsage.package._count.usages} из{" "}
                    {appointment.packageUsage.package.totalSessions})
                  </span>
                  {canWrite && (
                    <ActionButton
                      url={`/api/admin/appointments/${appointment.id}/package`}
                      method="DELETE"
                      confirmText="Вернуть сеанс на абонемент?"
                      variant="ghost"
                    >
                      Отменить списание
                    </ActionButton>
                  )}
                </div>
              ) : (
                canWrite &&
                balance.paid === 0 && (
                  <PackageUseControl appointmentId={appointment.id} packages={usablePackages} />
                )
              )}

              {appointment.payments.length > 0 && (
                <ul className="grid gap-2">
                  {appointment.payments.map((payment) => (
                    <li
                      key={payment.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 ${payment.voidedAt ? "opacity-50" : ""}`}
                    >
                      <span>
                        <span className="font-medium tabular-nums">
                          {payment.kind === "REFUND" ? "−" : ""}
                          {formatRub(payment.amount)}
                        </span>{" "}
                        · {paymentKindLabels[payment.kind]} · {paymentMethodLabels[payment.method]}{" "}
                        · {formatClinicDateTime(payment.paidAt, timezone)}
                        {payment.voidedAt && (
                          <span className="ml-1">· отменён: {payment.voidReason}</span>
                        )}
                      </span>
                      {canWriteFinance && !payment.voidedAt && (
                        <ActionButton
                          url={`/api/admin/payments/${payment.id}`}
                          method="DELETE"
                          reasonPrompt="Причина отмены платежа"
                          variant="ghost"
                        >
                          Отменить
                        </ActionButton>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {canWriteFinance && !appointment.packageUsage && advances.length > 0 && (
                <div className="grid gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
                  <p className="font-medium">Аванс клиента</p>
                  {advances.map((advance) => (
                    <div key={advance.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {formatRub(advance.amount)} · {paymentMethodLabels[advance.method]} ·{" "}
                        {formatClinicDate(advance.paidAt, timezone)}
                      </span>
                      <ActionButton
                        url={`/api/admin/payments/${advance.id}/allocate`}
                        method="POST"
                        body={{ appointmentId: appointment.id }}
                      >
                        Зачесть в эту запись
                      </ActionButton>
                    </div>
                  ))}
                </div>
              )}
              {canWriteFinance && !appointment.packageUsage && (
                <PaymentForm
                  clientId={appointment.clientId}
                  appointmentId={appointment.id}
                  defaultAmount={balance.due > 0 ? balance.due : undefined}
                  today={formatDateInTimezone(now, timezone)}
                />
              )}
            </CardContent>
          </Card>

          {canWrite && (
            <Card>
              <CardHeader>
                <CardTitle>Скидка и заметки</CardTitle>
              </CardHeader>
              <CardContent>
                <AppointmentEditor
                  appointmentId={appointment.id}
                  discountAmount={appointment.discountAmount}
                  promoCode={appointment.promoCode?.code ?? null}
                  internalComment={appointment.internalComment}
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {(canReadProtocol || canWriteInventory) && (
        <div className="grid gap-6 xl:grid-cols-2">
          {canReadProtocol && (
            <Card>
              <CardHeader>
                <CardTitle>Протокол процедуры</CardTitle>
              </CardHeader>
              <CardContent>
                <ProtocolForm
                  appointmentId={appointment.id}
                  isLaser={Boolean(appointment.resourceId)}
                  readOnly={!canWriteProtocol}
                  initial={
                    appointment.protocol
                      ? {
                          phototype: appointment.protocol.phototype,
                          zones: appointment.protocol.zones,
                          parameters: parseProtocolParameters(appointment.protocol.parametersJson),
                          skinReaction: appointment.protocol.skinReaction,
                          notes: appointment.protocol.notes
                        }
                      : null
                  }
                />
              </CardContent>
            </Card>
          )}
          {canWriteInventory && (
            <Card>
              <CardHeader>
                <CardTitle>Материалы на визит</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                {appointment.stockMovements.length > 0 && (
                  <ul className="grid gap-1 text-sm">
                    {appointment.stockMovements.map((movement) => (
                      <li key={movement.id}>
                        {movement.item.name}: {Math.abs(movement.delta)} {movement.item.unit}
                      </li>
                    ))}
                  </ul>
                )}
                <StockMovementForm
                  items={inventoryItems}
                  today={formatDateInTimezone(now, timezone)}
                  appointmentId={appointment.id}
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>История</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-sm">
            {appointment.statusHistory.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums text-muted-foreground">
                  {formatClinicDateTime(item.createdAt, timezone)}
                </span>
                <Badge className={appointmentStatusClasses[item.toStatus]}>
                  {appointmentStatusLabels[item.toStatus]}
                </Badge>
                {item.reason && <span className="text-muted-foreground">{item.reason}</span>}
                {item.changedByUser && (
                  <span className="text-muted-foreground">· {item.changedByUser.name}</span>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

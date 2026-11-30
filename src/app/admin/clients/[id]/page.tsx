import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus, MessageSquarePlus } from "lucide-react";
import { permissions } from "@/config/permissions";
import { ClientForm } from "@/components/admin/client-form";
import { ClientMessengers } from "@/components/admin/client-messengers";
import { isRevenuePayment } from "@/domain/finance/gift-certificate";
import { isMedicalDocumentKind, medicalDocumentLabels } from "@/domain/legal/medical-documents";
import { ClientNotes } from "@/components/admin/client-notes";
import { MergeClientForm } from "@/components/admin/merge-client-form";
import { ContactActions } from "@/components/admin/contact-actions";
import { PageHeader } from "@/components/admin/page-header";
import { PaymentForm } from "@/components/admin/payment-form";
import { SellPackageForm } from "@/components/admin/sell-package-form";
import { TaskForm } from "@/components/admin/task-form";
import { TaskList } from "@/components/admin/task-list";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { performerLabel } from "@/domain/appointment/appointment-labels";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import {
  loadActiveChannels,
  loadPackageServiceOptions,
  loadStaffUsers
} from "@/domain/booking/admin-booking-options";
import {
  packageStateClasses,
  packageStateLabels,
  paymentKindLabels,
  paymentMethodLabels,
  paymentStateClasses,
  paymentStateLabels
} from "@/domain/crm/finance-labels";
import {
  appointmentStatusClasses,
  appointmentStatusLabels,
  leadStatusClasses,
  leadStatusLabels
} from "@/domain/crm/status-labels";
import { appointmentBalance, formatRub, netPaid } from "@/domain/finance/money";
import { parseProtocolParameters } from "@/domain/inventory/inventory.schemas";
import { packageRemaining, packageState } from "@/domain/package/client-package";
import { canManageAllTasks } from "@/domain/task/task.service";
import { formatClinicDate, formatClinicDateTime, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const contactLabels = {
  PHONE: "звонок",
  WHATSAPP: "WhatsApp",
  TELEGRAM: "Telegram",
  EMAIL: "email"
} as const;

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.clientsRead);
  const canWrite = hasPermission(user, permissions.clientsWrite);
  const canBook = hasPermission(user, permissions.appointmentsWrite);
  const canReadFinance = hasPermission(user, permissions.financeRead);
  const canWriteFinance = hasPermission(user, permissions.financeWrite);
  const canReadTasks = hasPermission(user, permissions.tasksRead);
  const canWriteTasks = hasPermission(user, permissions.tasksWrite);
  const canReadProtocols = hasPermission(user, permissions.protocolsRead);

  const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true } });
  const timezone = settings?.timezone ?? "Asia/Chita";
  const now = new Date();

  const { id } = await params;
  const client = await prisma.client.findFirst({
    where: { id, deletedAt: null },
    include: {
      tags: { include: { tag: true } },
      assignedUser: true,
      referredBy: { select: { id: true, firstName: true, lastName: true, phone: true } },
      referrals: {
        where: { deletedAt: null },
        select: { id: true, firstName: true, lastName: true }
      },
      firstAttribution: { select: { source: true } },
      notes: {
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        include: { author: true }
      },
      leads: { orderBy: { createdAt: "desc" }, take: 10, include: { service: true } },
      appointments: {
        where: { deletedAt: null },
        orderBy: { startsAtUtc: "desc" },
        take: 30,
        include: {
          service: true,
          specialist: true,
          resource: true,
          payments: true,
          packageUsage: { select: { id: true } }
        }
      },
      consents: { orderBy: { acceptedAt: "desc" }, include: { legalDocument: true } },
      messengers: { orderBy: { linkedAt: "desc" } },
      signedDocuments: {
        orderBy: { signedAt: "desc" },
        include: { appointment: { select: { id: true, publicNumber: true } } }
      },
      packages: {
        orderBy: { purchasedAt: "desc" },
        include: { payments: true, _count: { select: { usages: true } } }
      },
      payments: { orderBy: { paidAt: "desc" }, take: 30 },
      protocols: {
        orderBy: { createdAt: "desc" },
        take: 20,
        include: {
          appointment: {
            select: {
              id: true,
              publicNumber: true,
              startsAtUtc: true,
              service: { select: { name: true } }
            }
          }
        }
      },
      tasks: {
        where: { status: "OPEN" },
        orderBy: { dueAt: "asc" },
        include: {
          assignedUser: { select: { name: true } },
          client: { select: { id: true, firstName: true, lastName: true, phone: true } },
          appointment: { select: { id: true, publicNumber: true } }
        }
      }
    }
  });
  if (!client) notFound();

  const [channels, users, packageServices] = await Promise.all([
    canWrite ? loadActiveChannels() : Promise.resolve([]),
    canWrite || canWriteTasks ? loadStaffUsers() : Promise.resolve([]),
    canWriteFinance ? loadPackageServiceOptions() : Promise.resolve([])
  ]);

  const name = `${client.firstName} ${client.lastName ?? ""}`.trim();
  const today = formatDateInTimezone(now, timezone);
  const visits = client.appointments.map((appointment) => ({
    appointment,
    balance: appointmentBalance({
      priceAtBooking: appointment.priceAtBooking,
      discountAmount: appointment.discountAmount,
      coveredByPackage: Boolean(appointment.packageUsage),
      payments: appointment.payments
    })
  }));
  const completed = visits.filter((visit) => visit.appointment.status === "COMPLETED");
  const debt = completed.reduce((sum, visit) => sum + Math.max(0, visit.balance.due), 0);
  // Погашения сертификатом — не деньги клиента: их заплатил покупатель сертификата.
  const totalPaid = netPaid(client.payments.filter(isRevenuePayment));
  const manageAllTasks = canManageAllTasks(user!);

  return (
    <div className="space-y-6">
      <Link
        href="/admin/clients"
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />К списку клиентов
      </Link>

      <PageHeader
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-1">
            {client.tags.map((item) => (
              <Badge key={item.tag.id}>{item.tag.name}</Badge>
            ))}
            <span>
              {client.phone} · источник: {client.firstAttribution?.source ?? "не указан"}
            </span>
          </span>
        }
        actions={
          <>
            <ContactActions phone={client.phone} />
            {canBook && (
              <Link
                href={`/admin/appointments/new?clientId=${client.id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:brightness-95"
              >
                <CalendarPlus className="h-4 w-4" />
                Записать
              </Link>
            )}
            {hasPermission(user, permissions.leadsWrite) && (
              <Link
                href={`/admin/leads/new?clientId=${client.id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-muted"
              >
                <MessageSquarePlus className="h-4 w-4" />
                Обращение
              </Link>
            )}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="pt-6 text-sm">
            <p className="text-muted-foreground">Визитов оказано</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{completed.length}</p>
          </CardContent>
        </Card>
        {canReadFinance && (
          <>
            <Card>
              <CardContent className="pt-6 text-sm">
                <p className="text-muted-foreground">Оплачено всего</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{formatRub(totalPaid)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6 text-sm">
                <p className="text-muted-foreground">Долг</p>
                <p
                  className={`mt-1 text-2xl font-semibold tabular-nums ${debt > 0 ? "text-destructive" : ""}`}
                >
                  {formatRub(debt)}
                </p>
              </CardContent>
            </Card>
          </>
        )}
        <Card>
          <CardContent className="pt-6 text-sm">
            <p className="text-muted-foreground">Последний визит</p>
            <p className="mt-1 text-2xl font-semibold">
              {completed[0]
                ? formatClinicDate(completed[0].appointment.startsAtUtc, timezone)
                : "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <dl className="grid gap-4 text-sm md:grid-cols-2 xl:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="mt-1 font-medium">{client.email ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Дата рождения</dt>
              <dd className="mt-1 font-medium">
                {client.birthDate
                  ? client.birthDate.toLocaleDateString("ru-RU", { timeZone: "UTC" })
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Связь</dt>
              <dd className="mt-1 font-medium">{contactLabels[client.preferredContactMethod]}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ответственный</dt>
              <dd className="mt-1 font-medium">{client.assignedUser?.name ?? "Не назначен"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Согласие на обработку ПДн</dt>
              <dd className="mt-1 font-medium">
                {client.personalDataConsentAt
                  ? formatClinicDate(client.personalDataConsentAt, timezone)
                  : "Нет"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Согласие на рассылку</dt>
              <dd className="mt-1 font-medium">
                {client.marketingConsentAt
                  ? formatClinicDate(client.marketingConsentAt, timezone)
                  : "Нет"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Порекомендовал(а)</dt>
              <dd className="mt-1 font-medium">
                {client.referredBy ? (
                  <Link
                    href={`/admin/clients/${client.referredBy.id}`}
                    className="text-primary hover:underline"
                  >
                    {client.referredBy.firstName} {client.referredBy.lastName ?? ""}
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Привёл(а) друзей</dt>
              <dd className="mt-1 font-medium">
                {client.referrals.length === 0
                  ? "—"
                  : client.referrals.map((friend, index) => (
                      <span key={friend.id}>
                        {index > 0 && ", "}
                        <Link
                          href={`/admin/clients/${friend.id}`}
                          className="text-primary hover:underline"
                        >
                          {friend.firstName}
                        </Link>
                      </span>
                    ))}
              </dd>
            </div>
          </dl>
          {client.internalComment && (
            <p className="mt-4 whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
              {client.internalComment}
            </p>
          )}
          {canWrite && (
            <details className="mt-4 rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Изменить данные клиента
              </summary>
              <div className="mt-4">
                <ClientForm
                  channels={channels}
                  users={users}
                  initial={{
                    id: client.id,
                    firstName: client.firstName,
                    lastName: client.lastName ?? "",
                    phone: client.phone,
                    email: client.email ?? "",
                    birthDate: client.birthDate ? client.birthDate.toISOString().slice(0, 10) : "",
                    preferredContactMethod: client.preferredContactMethod,
                    internalComment: client.internalComment ?? "",
                    tagNames: client.tags.map((item) => item.tag.name),
                    referredBy: client.referredBy
                      ? {
                          id: client.referredBy.id,
                          name: `${client.referredBy.firstName} ${client.referredBy.lastName ?? ""}`.trim(),
                          phone: client.referredBy.phone
                        }
                      : null,
                    assignedUserId: client.assignedUserId,
                    personalDataConsent: Boolean(client.personalDataConsentAt),
                    marketingConsent: Boolean(client.marketingConsentAt)
                  }}
                />
              </div>
            </details>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Визиты</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2">
          {visits.length === 0 && <p className="text-sm text-muted-foreground">Записей нет.</p>}
          {visits.map(({ appointment, balance }) => (
            <Link
              key={appointment.id}
              href={`/admin/appointments/${appointment.id}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm hover:bg-muted/40"
            >
              <div>
                <p className="font-medium">{appointment.service.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatClinicDateTime(appointment.startsAtUtc, timezone)} ·{" "}
                  {performerLabel(appointment)} · {appointment.publicNumber}
                </p>
              </div>
              <span className="flex flex-wrap gap-2">
                {canReadFinance && appointment.status === "COMPLETED" && (
                  <Badge className={paymentStateClasses[balance.state]}>
                    {paymentStateLabels[balance.state]}
                  </Badge>
                )}
                <Badge className={appointmentStatusClasses[appointment.status]}>
                  {appointmentStatusLabels[appointment.status]}
                </Badge>
              </span>
            </Link>
          ))}
        </CardContent>
      </Card>

      {canReadFinance && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Абонементы</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              {client.packages.length === 0 && (
                <p className="text-sm text-muted-foreground">Абонементов нет.</p>
              )}
              {client.packages.map((item) => {
                const state = packageState({
                  status: item.status,
                  totalSessions: item.totalSessions,
                  usedSessions: item._count.usages,
                  expiresAt: item.expiresAt,
                  now
                });
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                  >
                    <span>
                      <span className="font-medium">{item.title}</span> · осталось{" "}
                      {packageRemaining(item.totalSessions, item._count.usages)} из{" "}
                      {item.totalSessions} · оплачено {formatRub(netPaid(item.payments))} из{" "}
                      {formatRub(item.price)}
                      {item.expiresAt && ` · до ${formatClinicDate(item.expiresAt, timezone)}`}
                    </span>
                    <Badge className={packageStateClasses[state]}>
                      {packageStateLabels[state]}
                    </Badge>
                  </div>
                );
              })}
              {canWriteFinance && (
                <details className="rounded-md border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Оформить абонемент
                  </summary>
                  <div className="mt-4">
                    <SellPackageForm
                      services={packageServices}
                      today={today}
                      initialClient={{ id: client.id, name, phone: client.phone }}
                    />
                  </div>
                </details>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Платежи</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <ul className="grid gap-2 text-sm">
                {client.payments.map((payment) => (
                  <li
                    key={payment.id}
                    className={`flex flex-wrap justify-between gap-2 rounded-md border p-3 ${payment.voidedAt ? "opacity-50" : ""}`}
                  >
                    <span>
                      <span className="font-medium tabular-nums">
                        {payment.kind === "REFUND" ? "−" : ""}
                        {formatRub(payment.amount)}
                      </span>{" "}
                      · {paymentKindLabels[payment.kind]} · {paymentMethodLabels[payment.method]}
                      {payment.comment && ` · ${payment.comment}`}
                      {payment.voidedAt && ` · отменён`}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatClinicDate(payment.paidAt, timezone)}
                    </span>
                  </li>
                ))}
                {client.payments.length === 0 && (
                  <li className="text-muted-foreground">Платежей нет.</li>
                )}
              </ul>
              {canWriteFinance && (
                <details className="rounded-md border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Внести оплату или возврат без визита
                  </summary>
                  <div className="mt-4">
                    <PaymentForm clientId={client.id} today={today} />
                  </div>
                </details>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {canReadTasks && (
        <Card>
          <CardHeader>
            <CardTitle>Задачи по клиенту</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <TaskList
              tasks={client.tasks}
              timezone={timezone}
              now={now}
              canEdit={(task) =>
                canWriteTasks && (manageAllTasks || task.assignedUserId === user!.id)
              }
            />
            {canWriteTasks && (
              <details className="rounded-md border p-3">
                <summary className="cursor-pointer text-sm font-medium">Добавить задачу</summary>
                <div className="mt-4">
                  <TaskForm
                    users={users}
                    today={today}
                    canAssign={manageAllTasks}
                    fixedClient={{ id: client.id, name, phone: client.phone }}
                  />
                </div>
              </details>
            )}
          </CardContent>
        </Card>
      )}

      {client.signedDocuments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Подписанные документы</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {client.signedDocuments.map((document) => (
                <li
                  key={document.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2"
                >
                  <span>
                    <span className="font-medium">
                      {isMedicalDocumentKind(document.kind)
                        ? medicalDocumentLabels[document.kind]
                        : document.kind}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      подписан {formatClinicDate(document.signedAt, timezone)} · форма{" "}
                      {document.version}
                    </span>
                  </span>
                  {document.appointment && (
                    <Link
                      href={`/admin/appointments/${document.appointment.id}`}
                      className="text-primary hover:underline"
                    >
                      {document.appointment.publicNumber}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {client.messengers.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Бот клиники</CardTitle>
          </CardHeader>
          <CardContent>
            <ClientMessengers
              clientId={client.id}
              canWrite={canWrite}
              links={client.messengers.map((link) => ({
                id: link.id,
                label: link.platform === "max" ? "MAX" : "Telegram",
                linkedOn: formatClinicDate(link.linkedAt, timezone),
                unsubscribedOn: link.unsubscribedAt
                  ? formatClinicDate(link.unsubscribedAt, timezone)
                  : null
              }))}
            />
          </CardContent>
        </Card>
      )}

      {canReadProtocols && client.protocols.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Протоколы процедур</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {client.protocols.map((protocol) => {
                const parameters = parseProtocolParameters(protocol.parametersJson);
                const details = [
                  protocol.phototype ? `фототип ${protocol.phototype}` : null,
                  protocol.zones,
                  parameters.fluence ? `${parameters.fluence} Дж/см²` : null,
                  parameters.pulseMs ? `${parameters.pulseMs} мс` : null,
                  parameters.frequencyHz ? `${parameters.frequencyHz} Гц` : null,
                  parameters.product,
                  parameters.dose,
                  protocol.skinReaction ? `реакция: ${protocol.skinReaction}` : null
                ].filter(Boolean);
                return (
                  <li key={protocol.id} className="rounded-md border p-3">
                    <Link
                      href={`/admin/appointments/${protocol.appointment.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {formatClinicDate(protocol.appointment.startsAtUtc, timezone)} ·{" "}
                      {protocol.appointment.service.name}
                    </Link>
                    <p className="mt-1 text-muted-foreground">
                      {details.join(" · ") || "без параметров"}
                    </p>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      {client.leads.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Заявки</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {client.leads.map((lead) => (
              <div
                key={lead.id}
                className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{lead.service?.name ?? "Услуга не выбрана"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    №{lead.publicNumber} · {formatClinicDate(lead.createdAt, timezone)}
                  </p>
                </div>
                <Badge className={leadStatusClasses[lead.status]}>
                  {leadStatusLabels[lead.status]}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {client.consents.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Согласия</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {client.consents.map((consent) => (
              <div
                key={consent.id}
                className="flex items-center justify-between gap-3 rounded-md border p-3"
              >
                <span>{consent.legalDocument.title}</span>
                <span className="text-muted-foreground">
                  {formatClinicDate(consent.acceptedAt, timezone)} ·{" "}
                  {consent.source === "ADMIN" ? "в клинике" : "на сайте"}
                  {consent.revokedAt ? " · отозвано" : ""}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Заметки</CardTitle>
        </CardHeader>
        <CardContent>
          <ClientNotes
            clientId={client.id}
            canWrite={canWrite}
            notes={client.notes.map((note) => ({
              id: note.id,
              body: note.body,
              authorName: note.author.name,
              createdAt: formatClinicDateTime(note.createdAt, timezone)
            }))}
          />
        </CardContent>
      </Card>

      {canWrite && (
        <Card>
          <CardHeader>
            <CardTitle>Объединить с дублем</CardTitle>
          </CardHeader>
          <CardContent>
            <details className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Найти вторую карточку этого клиента
              </summary>
              <div className="mt-3">
                <MergeClientForm
                  clientId={client.id}
                  clientName={`${client.firstName} ${client.lastName ?? ""}`.trim()}
                />
              </div>
            </details>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

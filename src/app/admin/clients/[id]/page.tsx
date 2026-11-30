import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus, Pencil, Phone } from "lucide-react";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { performerLabel } from "@/domain/appointment/appointment-labels";
import {
  appointmentStatusClasses,
  appointmentStatusLabels,
  leadStatusClasses,
  leadStatusLabels
} from "@/domain/crm/status-labels";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientFormPanel } from "@/components/admin/client-form-panel";
import { ClientNotes } from "@/components/admin/client-notes";
import { ClientTags } from "@/components/admin/client-tags";
import { NewAppointmentButton } from "@/components/admin/new-appointment-button";
import { NewTaskButton } from "@/components/admin/new-task-button";
import { TaskItem } from "@/components/admin/task-item";
import { OpenAppointmentButton } from "@/components/admin/open-appointment-button";
import { canManageTasks } from "@/domain/task/task.service";
import { toTaskView, taskViewInclude } from "@/domain/task/task-view";
import { formatClinicDate, formatClinicDateTime } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const HISTORY_LIMIT = 50;

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{value}</dd>
    </div>
  );
}

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!can(user, permissions.clientsRead)) return <AccessDenied />;
  const canWrite = hasPermission(user, permissions.clientsWrite);
  const canSeeAppointments = hasPermission(user, permissions.appointmentsRead);
  // Специалист без права редактирования видит в истории только свои приёмы.
  const ownOnly = !hasPermission(user, permissions.appointmentsWrite);

  const manager = canManageTasks(user);
  const { id } = await params;
  const [settings, client, allTags, tasks] = await Promise.all([
    prisma.clinicSettings.findFirst({ select: { timezone: true } }),
    prisma.client.findFirst({
      where: { id, deletedAt: null },
      include: {
        tags: { include: { tag: true }, orderBy: { tag: { name: "asc" } } },
        notes: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, include: { author: true } },
        leads: { orderBy: { createdAt: "desc" }, take: 10, include: { service: true } },
        appointments: {
          where: {
            deletedAt: null,
            ...(ownOnly ? { specialistId: user?.specialistId ?? "__none__" } : {})
          },
          orderBy: { startsAtUtc: "desc" },
          take: HISTORY_LIMIT,
          include: { service: true, specialist: true, resource: true }
        },
        consents: { orderBy: { acceptedAt: "desc" }, include: { legalDocument: true } }
      }
    }),
    prisma.tag.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
    prisma.task.findMany({
      where: {
        clientId: id,
        status: "OPEN",
        ...(manager ? {} : { assignedUserId: user?.id ?? "__none__" })
      },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      include: taskViewInclude
    })
  ]);
  if (!client) notFound();

  const timezone = settings?.timezone ?? "Asia/Chita";
  const fullName = `${client.firstName} ${client.lastName ?? ""}`.trim();
  const now = new Date();
  const active = ["PENDING_CONFIRMATION", "CONFIRMED", "ARRIVED"];
  const upcoming = client.appointments
    .filter((item) => item.startsAtUtc >= now && active.includes(item.status))
    .reverse();
  const history = client.appointments.filter((item) => !upcoming.includes(item));
  const completed = client.appointments.filter((item) => item.status === "COMPLETED");
  const spent = completed.reduce((sum, item) => sum + (item.priceAtBooking ?? 0), 0);
  const noShows = client.appointments.filter((item) => item.status === "NO_SHOW").length;

  const appointmentRow = (appointment: (typeof client.appointments)[number]) => (
    <OpenAppointmentButton
      key={appointment.id}
      appointmentId={appointment.id}
      className="flex w-full items-center justify-between gap-3 rounded-md border p-3 text-sm transition hover:bg-muted/60"
    >
      <span className="min-w-0">
        <span className="block font-medium">{appointment.service.name}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {formatClinicDateTime(appointment.startsAtUtc, timezone)} · {performerLabel(appointment)}
        </span>
      </span>
      <Badge className={appointmentStatusClasses[appointment.status]}>
        {appointmentStatusLabels[appointment.status]}
      </Badge>
    </OpenAppointmentButton>
  );

  return (
    <div className="space-y-6">
      <Link href="/admin/clients" className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" />
        К списку клиентов
      </Link>

      <header className="flex flex-col gap-4 border-b pb-5 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{fullName}</h1>
          <div className="mt-2">
            <ClientTags
              clientId={client.id}
              tags={client.tags.map((item) => item.tag.name)}
              suggestions={allTags.map((item) => item.name)}
              canWrite={canWrite}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`tel:${client.phone.replace(/[^\d+]/g, "")}`}
            className="inline-flex h-10 items-center gap-2 rounded-md border bg-card px-3.5 text-sm font-medium hover:bg-muted"
          >
            <Phone className="h-4 w-4" />
            {client.phone}
          </a>
          {canWrite && (
            <ClientFormPanel
              clientId={client.id}
              initial={{
                firstName: client.firstName,
                lastName: client.lastName ?? "",
                phone: client.phone,
                email: client.email ?? "",
                birthDate: client.birthDate ? client.birthDate.toISOString().slice(0, 10) : "",
                internalComment: client.internalComment ?? ""
              }}
              trigger={
                <>
                  <Pencil className="h-4 w-4" />
                  Изменить
                </>
              }
            />
          )}
          <NewTaskButton prefill={{ clientId: client.id, context: fullName }} />
          <NewAppointmentButton prefill={{ client: { id: client.id, name: fullName, phone: client.phone } }}>
            <CalendarPlus className="h-4 w-4" />
            Записать
          </NewAppointmentButton>
        </div>
      </header>

      <Card>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <Fact label="Оказано услуг" value={completed.length} />
            <Fact label="На сумму" value={spent > 0 ? `${spent.toLocaleString("ru-RU")} ₽` : "—"} />
            <Fact label="Неявок" value={noShows} />
            <Fact label="Email" value={client.email ?? "—"} />
            <Fact
              label="Дата рождения"
              value={client.birthDate ? client.birthDate.toLocaleDateString("ru-RU", { timeZone: "UTC" }) : "—"}
            />
            <Fact label="В базе с" value={formatClinicDate(client.createdAt, timezone)} />
          </dl>
          {client.internalComment && (
            <p className="mt-4 whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{client.internalComment}</p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid grid-cols-1 content-start gap-6">
          {canSeeAppointments && (
            <Card>
              <CardHeader>
                <CardTitle>Предстоящие записи</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {upcoming.length === 0 && <p className="text-sm text-muted-foreground">Клиент никуда не записан.</p>}
                {upcoming.map(appointmentRow)}
              </CardContent>
            </Card>
          )}

          {canSeeAppointments && (
            <Card>
              <CardHeader>
                <CardTitle>История визитов</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {history.length === 0 && <p className="text-sm text-muted-foreground">Визитов пока не было.</p>}
                {history.map(appointmentRow)}
                {client.appointments.length === HISTORY_LIMIT && (
                  <p className="text-xs text-muted-foreground">Показаны последние {HISTORY_LIMIT} записей.</p>
                )}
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
                  <div key={lead.id} className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">{lead.service?.name ?? "Услуга не выбрана"}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatClinicDate(lead.createdAt, timezone)}
                        {lead.comment ? ` · «${lead.comment}»` : ""}
                      </p>
                    </div>
                    <Badge className={leadStatusClasses[lead.status]}>{leadStatusLabels[lead.status]}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="grid grid-cols-1 content-start gap-6">
          {(tasks.length > 0 || manager) && (
            <Card>
              <CardHeader>
                <CardTitle>Задачи</CardTitle>
              </CardHeader>
              <CardContent className="py-1">
                {tasks.length === 0 ? (
                  <p className="py-3 text-sm text-muted-foreground">Открытых задач по клиенту нет.</p>
                ) : (
                  <div className="divide-y">
                    {tasks.map((task) => (
                      <TaskItem
                        key={task.id}
                        task={toTaskView(task, timezone)}
                        showClient={false}
                        canComplete={manager || task.assignedUserId === user?.id}
                      />
                    ))}
                  </div>
                )}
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

          <Card>
            <CardHeader>
              <CardTitle>Согласия</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {client.consents.length === 0 && (
                <p className="text-muted-foreground">
                  Согласий с сайта нет — клиент заведён сотрудником. Согласие на обработку данных берётся в клинике.
                </p>
              )}
              {client.consents.map((consent) => (
                <div key={consent.id} className="flex items-center justify-between gap-3">
                  <span>{consent.legalDocument.title}</span>
                  <span className="whitespace-nowrap text-muted-foreground">
                    {formatClinicDate(consent.acceptedAt, timezone)}
                    {consent.revokedAt ? " · отозвано" : ""}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import { CalendarPlus, HeartHandshake } from "lucide-react";
import type { ReactNode } from "react";
import { permissions } from "@/config/permissions";
import { ActionButton } from "@/components/admin/action-button";
import { ContactActions } from "@/components/admin/contact-actions";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import {
  birthdayText,
  courseReminderText,
  hasAnyReviewLink,
  parseReviewLinks,
  reactivationText,
  reviewRequestText,
  visitReminderText
} from "@/domain/retention/messages";
import { loadRetention } from "@/domain/retention/retention.service";
import { formatClinicDate, formatClinicDateTime } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

function Section({
  title,
  description,
  count,
  children
}: {
  title: string;
  description: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {title} <span className="text-muted-foreground">{count}</span>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {count === 0 ? (
          <p className="text-sm text-muted-foreground">Сейчас никого.</p>
        ) : (
          <ul className="grid gap-3">{children}</ul>
        )}
      </CardContent>
    </Card>
  );
}

function Row({
  title,
  meta,
  children
}: {
  title: ReactNode;
  meta: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="grid gap-2 rounded-md border p-3 text-sm lg:grid-cols-[1fr_auto] lg:items-center">
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-muted-foreground">{meta}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </li>
  );
}

const clientLink = (client: { id: string; firstName: string; lastName: string | null }) => (
  <Link href={`/admin/clients/${client.id}`} className="text-primary hover:underline">
    {client.firstName} {client.lastName ?? ""}
  </Link>
);

export default async function RetentionPage() {
  const user = await getCurrentUser();
  assertPermission(user, permissions.clientsRead);
  const canWrite = hasPermission(user, permissions.appointmentsWrite);
  const timezone = await clinicTimezone();
  const [data, settings] = await Promise.all([
    loadRetention(timezone),
    prisma.clinicSettings.findFirst({ select: { reviewLinksJson: true } })
  ]);
  const reviewLinks = parseReviewLinks(settings?.reviewLinksJson);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={HeartHandshake}
        title="Удержание"
        description="Кому сегодня написать: напомнить о визите, позвать на следующий сеанс, попросить отзыв."
      />

      <Section
        title="Напомнить о визите"
        description="Записи на сегодня и завтра, о которых ещё не напомнили."
        count={data.reminders.length}
      >
        {data.reminders.map((item) => {
          const text = visitReminderText(
            item.client.firstName,
            item.service.name,
            formatClinicDateTime(item.startsAtUtc, timezone)
          );
          return (
            <Row
              key={item.id}
              title={clientLink(item.client)}
              meta={`${item.service.name} · ${formatClinicDateTime(item.startsAtUtc, timezone)}`}
            >
              <ContactActions phone={item.client.phone} text={text} />
              {canWrite && (
                <ActionButton
                  url={`/api/admin/appointments/${item.id}`}
                  method="PATCH"
                  body={{ reminderSent: true }}
                >
                  Напомнили
                </ActionButton>
              )}
            </Row>
          );
        })}
      </Section>

      <Section
        title="Пора на следующий сеанс"
        description="Курс по интервалу услуги (лазер — каждые 6 недель), без будущей записи."
        count={data.courseDue.length}
      >
        {data.courseDue.map((item) => (
          <Row
            key={`${item.clientId}-${item.serviceId}`}
            title={clientLink(item.client)}
            meta={`${item.serviceName} · последний визит ${formatClinicDate(item.lastVisitAt, timezone)} · ${
              item.daysOverdue >= 0
                ? `пора уже ${item.daysOverdue} дн.`
                : `через ${-item.daysOverdue} дн.`
            }`}
          >
            <ContactActions
              phone={item.client.phone}
              text={courseReminderText(item.client.firstName, item.serviceName)}
            />
            {canWrite && (
              <Link
                href={`/admin/appointments/new?clientId=${item.clientId}&serviceId=${item.serviceId}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:brightness-95"
              >
                <CalendarPlus className="h-4 w-4" />
                Записать
              </Link>
            )}
          </Row>
        ))}
      </Section>

      <Section
        title="Попросить отзыв"
        description={
          hasAnyReviewLink(reviewLinks)
            ? "Визиты за 2 недели — отправьте ссылку на Яндекс Карты, 2ГИС или ПроДокторов."
            : "Визиты за 2 недели. Добавьте ссылки на карточки клиники в «Настройках», чтобы они попадали в сообщение."
        }
        count={data.reviewQueue.length}
      >
        {data.reviewQueue.map((item) => (
          <Row
            key={item.id}
            title={clientLink(item.client)}
            meta={`${item.service.name} · ${formatClinicDate(item.startsAtUtc, timezone)}`}
          >
            <ContactActions
              phone={item.client.phone}
              text={reviewRequestText(item.client.firstName, reviewLinks)}
            />
            {canWrite && (
              <ActionButton
                url={`/api/admin/appointments/${item.id}`}
                method="PATCH"
                body={{ reviewRequested: true }}
              >
                Попросили
              </ActionButton>
            )}
          </Row>
        ))}
      </Section>

      <Section
        title="Дни рождения"
        description="Ближайшие 14 дней. Писать можно тем, кто согласился на рассылку."
        count={data.birthdays.length}
      >
        {data.birthdays.map((item) => (
          <Row
            key={item.clientId}
            title={clientLink(item.client)}
            meta={`${item.daysUntil === 0 ? "сегодня" : `через ${item.daysUntil} дн.`} · исполнится ${item.age}`}
          >
            {item.client.marketingConsentAt ? (
              <ContactActions
                phone={item.client.phone}
                text={birthdayText(item.client.firstName)}
              />
            ) : (
              <span className="text-xs text-muted-foreground">нет согласия на рассылку</span>
            )}
          </Row>
        ))}
      </Section>

      <Section
        title="Давно не были"
        description="Последний визит больше 90 дней назад и нет новой записи."
        count={data.lapsed.length}
      >
        {data.lapsed.slice(0, 100).map((item) => (
          <Row
            key={item.clientId}
            title={clientLink(item.client)}
            meta={`последний визит ${formatClinicDate(item.lastVisitAt, timezone)} · ${item.daysSince} дн. назад`}
          >
            {item.client.marketingConsentAt ? (
              <ContactActions
                phone={item.client.phone}
                text={reactivationText(item.client.firstName)}
              />
            ) : (
              <span className="text-xs text-muted-foreground">нет согласия на рассылку</span>
            )}
          </Row>
        ))}
      </Section>
    </div>
  );
}

import Link from "next/link";
import { ArrowLeft, CalendarPlus } from "lucide-react";
import { permissions } from "@/config/permissions";
import { AdminBookingForm } from "@/components/admin/admin-booking-form";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import {
  clinicTimezone,
  loadActiveChannels,
  loadBookingServiceOptions
} from "@/domain/booking/admin-booking-options";
import { formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export default async function NewAppointmentPage({
  searchParams
}: {
  searchParams: Promise<{
    clientId?: string;
    leadId?: string;
    serviceId?: string;
    /** Из календаря: выбранные день, время и специалист. */
    date?: string;
    time?: string;
    specialistId?: string;
  }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.appointmentsWrite);
  const query = await searchParams;

  const [services, channels, timezone, lead] = await Promise.all([
    loadBookingServiceOptions(),
    loadActiveChannels(),
    clinicTimezone(),
    query.leadId
      ? prisma.lead.findUnique({ where: { id: query.leadId }, include: { client: true } })
      : Promise.resolve(null)
  ]);
  const clientId = lead?.clientId ?? query.clientId;
  const client = clientId
    ? await prisma.client.findFirst({ where: { id: clientId, deletedAt: null } })
    : null;
  const today = formatDateInTimezone(new Date(), timezone);
  const initialDate =
    typeof query.date === "string" && DATE_KEY.test(query.date) && query.date >= today
      ? query.date
      : undefined;
  const initialTime =
    typeof query.time === "string" && TIME.test(query.time) ? query.time : undefined;

  return (
    <div className="space-y-6">
      <Link
        href="/admin/appointments"
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />К записям
      </Link>
      <PageHeader
        icon={CalendarPlus}
        title="Новая запись"
        description={
          lead
            ? `По заявке №${lead.publicNumber}: после записи заявка получит статус «Записан».`
            : "Запись по звонку, в мессенджере или при визите. Можно на сегодня."
        }
      />
      <Card>
        <CardContent className="pt-6">
          <AdminBookingForm
            services={services}
            channels={channels}
            today={today}
            initialDate={initialDate}
            initialTime={initialDate ? initialTime : undefined}
            initialSpecialistId={
              typeof query.specialistId === "string" ? query.specialistId : undefined
            }
            initialClient={
              client
                ? {
                    id: client.id,
                    name: `${client.firstName} ${client.lastName ?? ""}`.trim(),
                    phone: client.phone
                  }
                : null
            }
            initialServiceId={query.serviceId ?? lead?.serviceId ?? undefined}
            leadId={lead?.id}
          />
        </CardContent>
      </Card>
    </div>
  );
}

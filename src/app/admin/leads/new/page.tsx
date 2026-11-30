import Link from "next/link";
import { ArrowLeft, MessageSquarePlus } from "lucide-react";
import { permissions } from "@/config/permissions";
import { LeadForm } from "@/components/admin/lead-form";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import {
  clinicTimezone,
  loadActiveChannels,
  loadBookingServiceOptions,
  loadStaffUsers
} from "@/domain/booking/admin-booking-options";
import { formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

export default async function NewLeadPage({
  searchParams
}: {
  searchParams: Promise<{ clientId?: string }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.leadsWrite);
  const { clientId } = await searchParams;

  const [services, channels, staff, timezone, client] = await Promise.all([
    loadBookingServiceOptions(),
    loadActiveChannels(),
    loadStaffUsers(),
    clinicTimezone(),
    typeof clientId === "string"
      ? prisma.client.findFirst({ where: { id: clientId, deletedAt: null } })
      : Promise.resolve(null)
  ]);

  return (
    <div className="space-y-6">
      <Link
        href="/admin/leads"
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />К заявкам
      </Link>
      <PageHeader
        icon={MessageSquarePlus}
        title="Новое обращение"
        description="Клиент позвонил или написал, но время ещё не выбрал. Обращение попадёт в заявки, а задача «связаться» — ответственному."
      />
      <Card>
        <CardContent className="pt-6">
          <LeadForm
            services={services}
            channels={channels}
            staff={staff}
            currentUserId={user!.id}
            today={formatDateInTimezone(new Date(), timezone)}
            initialClient={
              client
                ? {
                    id: client.id,
                    name: `${client.firstName} ${client.lastName ?? ""}`.trim(),
                    phone: client.phone
                  }
                : null
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}

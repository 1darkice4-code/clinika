import Link from "next/link";
import { ArrowLeft, UserPlus } from "lucide-react";
import { permissions } from "@/config/permissions";
import { ClientForm } from "@/components/admin/client-form";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { loadActiveChannels, loadStaffUsers } from "@/domain/booking/admin-booking-options";

export default async function NewClientPage() {
  const user = await getCurrentUser();
  assertPermission(user, permissions.clientsWrite);
  const [channels, users] = await Promise.all([loadActiveChannels(), loadStaffUsers()]);

  return (
    <div className="space-y-6">
      <Link
        href="/admin/clients"
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />К списку клиентов
      </Link>
      <PageHeader
        icon={UserPlus}
        title="Новый клиент"
        description="Для звонков, визитов без записи и переноса базы."
      />
      <Card>
        <CardContent className="pt-6">
          <ClientForm channels={channels} users={users} />
        </CardContent>
      </Card>
    </div>
  );
}

import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { AppointmentUiProvider } from "@/components/admin/appointment-ui";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { hasPermission } from "@/domain/auth/rbac";
import { prisma } from "@/lib/prisma";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true } });

  return (
    <AppointmentUiProvider
      canWrite={hasPermission(user, permissions.appointmentsWrite)}
      timezone={settings?.timezone ?? "Asia/Chita"}
    >
      <div className="min-h-screen bg-background lg:flex">
        <AdminNav permissions={user.permissions} userName={user.name} roles={user.roles} />
        <div className="min-w-0 flex-1">
          <main className="mx-auto max-w-[1600px] space-y-8 p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </AppointmentUiProvider>
  );
}

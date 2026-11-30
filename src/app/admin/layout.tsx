import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { CrmUiProvider } from "@/components/admin/crm-ui";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { hasPermission } from "@/domain/auth/rbac";
import { canManageTasks } from "@/domain/task/task.service";
import { localDateTimeToUtc } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";
import { addDaysKey, clinicTodayKey } from "@/lib/week";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true } });
  const timezone = settings?.timezone ?? "Asia/Chita";
  const tomorrowStart = localDateTimeToUtc(addDaysKey(clinicTodayKey(timezone), 1), "00:00", timezone);

  // Счётчики в меню: новые заявки и мои задачи на сегодня (включая просроченные).
  const [newLeads, myDueTasks] = await Promise.all([
    hasPermission(user, permissions.leadsRead) ? prisma.lead.count({ where: { status: "NEW" } }) : 0,
    prisma.task.count({ where: { assignedUserId: user.id, status: "OPEN", dueAt: { lt: tomorrowStart } } })
  ]);

  return (
    <CrmUiProvider
      canWrite={hasPermission(user, permissions.appointmentsWrite)}
      canManageTasks={canManageTasks(user)}
      timezone={timezone}
    >
      <div className="min-h-screen bg-background lg:flex">
        <AdminNav
          permissions={user.permissions}
          userName={user.name}
          roles={user.roles}
          badges={{ "/admin/leads": newLeads, "/admin/tasks": myDueTasks }}
        />
        <div className="min-w-0 flex-1">
          <main className="mx-auto max-w-[1600px] space-y-8 p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </CrmUiProvider>
  );
}

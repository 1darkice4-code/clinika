import { permissions } from "@/config/permissions";
import { UserCatalog } from "@/components/admin/user-catalog";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can } from "@/domain/auth/rbac";
import { formatClinicDateTime } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

export default async function UsersPage() {
  const user = await getCurrentUser();
  if (!can(user, permissions.usersManage)) return <AccessDenied />;

  const [users, settings] = await Promise.all([
    prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        status: true,
        lastLoginAt: true,
        roles: { select: { role: { select: { code: true } } } },
        specialist: { select: { firstName: true, lastName: true } }
      },
      orderBy: [{ status: "asc" }, { createdAt: "asc" }]
    }),
    prisma.clinicSettings.findFirst({ select: { timezone: true } })
  ]);
  const timezone = settings?.timezone ?? "Asia/Chita";

  return (
    <UserCatalog
      currentUserId={user!.id}
      rows={users.map((item) => ({
        id: item.id,
        name: item.name,
        email: item.email,
        phone: item.phone,
        status: item.status,
        roles: item.roles.map((role) => role.role.code),
        specialistName: item.specialist ? `${item.specialist.firstName} ${item.specialist.lastName}` : null,
        lastLogin: item.lastLoginAt ? formatClinicDateTime(item.lastLoginAt, timezone) : null
      }))}
    />
  );
}

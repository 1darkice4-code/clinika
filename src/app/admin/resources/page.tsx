import { Zap } from "lucide-react";
import { permissions } from "@/config/permissions";
import { EmptyState } from "@/components/admin/empty-state";
import { ResourceCatalog } from "@/components/admin/resource-catalog";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { prisma } from "@/lib/prisma";

export default async function AdminResourcesPage() {
  const user = await getCurrentUser();
  if (!can(user, permissions.contentRead)) return <AccessDenied />;

  const [resources, specialists] = await Promise.all([
    prisma.resource.findMany({
      where: { deletedAt: null },
      include: {
        operators: { where: { isActive: true }, select: { specialistId: true } },
        _count: { select: { services: { where: { deletedAt: null } } } }
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
    }),
    prisma.specialist.findMany({
      where: { deletedAt: null, isActive: true },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ sortOrder: "asc" }, { lastName: "asc" }]
    })
  ]);

  return (
    <ResourceCatalog
      rows={resources.map((resource) => ({
        id: resource.id,
        name: resource.name,
        slug: resource.slug,
        isActive: resource.isActive,
        sortOrder: resource.sortOrder,
        operatorIds: resource.operators.map((item) => item.specialistId),
        serviceCount: resource._count.services
      }))}
      specialists={specialists.map((item) => ({ id: item.id, name: `${item.firstName} ${item.lastName}` }))}
      canWrite={hasPermission(user, permissions.contentWrite)}
      emptyState={
        <EmptyState
          icon={Zap}
          title="Аппаратов нет"
          description="Добавьте аппарат, если на нём работают несколько специалистов по общей очереди."
        />
      }
    />
  );
}

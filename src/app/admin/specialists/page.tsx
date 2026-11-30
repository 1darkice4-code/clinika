import { Stethoscope } from "lucide-react";
import { permissions } from "@/config/permissions";
import { EmptyState } from "@/components/admin/empty-state";
import { SpecialistCatalog } from "@/components/admin/specialist-catalog";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { prisma } from "@/lib/prisma";

export default async function AdminSpecialistsPage() {
  const user = await getCurrentUser();
  if (!can(user, permissions.contentRead)) return <AccessDenied />;
  const canWrite = hasPermission(user, permissions.contentWrite);

  const [specialists, services, users] = await Promise.all([
    prisma.specialist.findMany({
      where: { deletedAt: null },
      include: {
        services: { where: { isActive: true, service: { deletedAt: null } }, select: { serviceId: true } },
        user: { select: { email: true } }
      },
      orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { lastName: "asc" }]
    }),
    prisma.service.findMany({
      where: { deletedAt: null, requiresResourceId: null },
      include: { category: { select: { name: true } } },
      orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }, { name: "asc" }]
    }),
    canWrite
      ? prisma.user.findMany({
          where: { status: { not: "DELETED" }, deletedAt: null },
          select: { id: true, email: true, name: true, specialist: { select: { id: true } } },
          orderBy: { name: "asc" }
        })
      : Promise.resolve([])
  ]);

  return (
    <SpecialistCatalog
      rows={specialists.map((specialist) => ({
        id: specialist.id,
        firstName: specialist.firstName,
        lastName: specialist.lastName,
        slug: specialist.slug,
        position: specialist.position,
        specialization: specialist.specialization,
        experienceYears: specialist.experienceYears,
        education: specialist.education,
        certificates: specialist.certificates,
        description: specialist.description,
        isActive: specialist.isActive,
        sortOrder: specialist.sortOrder,
        userId: specialist.userId,
        userEmail: specialist.user?.email ?? null,
        serviceIds: specialist.services.map((item) => item.serviceId)
      }))}
      services={services.map((service) => ({ id: service.id, name: service.name, category: service.category.name }))}
      users={users.map((item) => ({
        id: item.id,
        label: `${item.name} (${item.email})`,
        linkedSpecialistId: item.specialist?.id ?? null
      }))}
      canWrite={canWrite}
      emptyState={
        <EmptyState
          icon={Stethoscope}
          title="Специалистов пока нет"
          description="Добавьте первого специалиста, чтобы к нему можно было записаться."
        />
      }
    />
  );
}

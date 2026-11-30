import type { Prisma } from "@prisma/client/index";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;

export const segmentSchema = z.object({
  consent: z.enum(["marketing", "all"]).catch("marketing"),
  visited: z.enum(["any", "never", "ever"]).catch("any"),
  inactiveDays: z.coerce.number().int().min(0).max(3650).optional().catch(undefined),
  categoryId: z.string().max(60).optional().catch(undefined),
  tag: z.string().max(40).optional().catch(undefined),
  activePackage: z.enum(["any", "yes", "no"]).catch("any")
});

export type SegmentFilters = z.infer<typeof segmentSchema>;

export type SegmentRecipient = {
  id: string;
  name: string;
  phone: string;
  lastVisitAt: Date | null;
  hasMarketingConsent: boolean;
};

export function parseSegment(params: Record<string, string | undefined>): SegmentFilters {
  return segmentSchema.parse({
    consent: params.consent,
    visited: params.visited,
    inactiveDays: params.inactiveDays || undefined,
    categoryId: params.categoryId || undefined,
    tag: params.tag || undefined,
    activePackage: params.activePackage
  });
}

/** Клиенты под фильтры рассылки. По умолчанию — только с согласием на рекламные сообщения. */
export async function loadSegment(
  filters: SegmentFilters,
  limit = 1000
): Promise<SegmentRecipient[]> {
  const and: Prisma.ClientWhereInput[] = [{ deletedAt: null }];
  if (filters.consent === "marketing") and.push({ marketingConsentAt: { not: null } });
  if (filters.tag) and.push({ tags: { some: { tag: { name: filters.tag } } } });
  if (filters.categoryId) {
    and.push({
      appointments: { some: { status: "COMPLETED", service: { categoryId: filters.categoryId } } }
    });
  }
  if (filters.visited === "never") and.push({ appointments: { none: { status: "COMPLETED" } } });
  if (filters.visited === "ever" || filters.inactiveDays !== undefined) {
    and.push({ appointments: { some: { status: "COMPLETED" } } });
  }
  if (filters.activePackage === "yes") and.push({ packages: { some: { status: "ACTIVE" } } });
  if (filters.activePackage === "no") and.push({ packages: { none: { status: "ACTIVE" } } });

  const clients = await prisma.client.findMany({
    where: { AND: and },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, firstName: true, lastName: true, phone: true, marketingConsentAt: true }
  });
  const lastVisits = await prisma.appointment.groupBy({
    by: ["clientId"],
    where: {
      clientId: { in: clients.map((client) => client.id) },
      status: "COMPLETED",
      deletedAt: null
    },
    _max: { startsAtUtc: true }
  });
  const lastVisitById = new Map(lastVisits.map((item) => [item.clientId, item._max.startsAtUtc]));
  const threshold =
    filters.inactiveDays !== undefined ? Date.now() - filters.inactiveDays * DAY_MS : null;

  return clients
    .map((client) => ({
      id: client.id,
      name: `${client.firstName} ${client.lastName ?? ""}`.trim(),
      phone: client.phone,
      lastVisitAt: lastVisitById.get(client.id) ?? null,
      hasMarketingConsent: Boolean(client.marketingConsentAt)
    }))
    .filter(
      (client) =>
        threshold === null ||
        (client.lastVisitAt !== null && client.lastVisitAt.getTime() < threshold)
    );
}

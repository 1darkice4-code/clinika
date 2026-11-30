import type { AppointmentStatus, LeadStatus, Prisma } from "@prisma/client/index";
import { normalizePhone } from "@/domain/client/phone";
import { dayRange } from "@/domain/finance/period";

/** Поиск клиента по имени, фамилии, email или телефону (в любом написании). */
export function clientTextSearch(query: string): Prisma.ClientWhereInput | undefined {
  const text = query.trim();
  if (!text) return undefined;
  const or: Prisma.ClientWhereInput[] = [
    { firstName: { contains: text, mode: "insensitive" } },
    { lastName: { contains: text, mode: "insensitive" } },
    { email: { contains: text, mode: "insensitive" } }
  ];
  try {
    or.push({ normalizedPhone: { contains: normalizePhone(text) } });
  } catch {
    const digits = text.replace(/\D/g, "");
    if (digits.length >= 3) or.push({ normalizedPhone: { contains: digits } });
  }
  return { OR: or };
}

/** Период [from, to] по датам клиники; любая граница может быть пустой. */
export function periodWhere(
  from: string,
  to: string,
  timezone: string
): { gte?: Date; lt?: Date } | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: dayRange(from, timezone).startUtc } : {}),
    ...(to ? { lt: dayRange(to, timezone).endUtc } : {})
  };
}

export const APPOINTMENT_STATUS_FILTERS = {
  active: { label: "Активные", statuses: ["PENDING_CONFIRMATION", "CONFIRMED", "ARRIVED"] },
  PENDING_CONFIRMATION: { label: "Ждут подтверждения", statuses: ["PENDING_CONFIRMATION"] },
  CONFIRMED: { label: "Подтверждены", statuses: ["CONFIRMED"] },
  ARRIVED: { label: "Клиент пришёл", statuses: ["ARRIVED"] },
  COMPLETED: { label: "Оказаны", statuses: ["COMPLETED"] },
  NO_SHOW: { label: "Неявки", statuses: ["NO_SHOW"] },
  cancelled: { label: "Отменены", statuses: ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"] },
  RESCHEDULED: { label: "Перенесены", statuses: ["RESCHEDULED"] }
} satisfies Record<string, { label: string; statuses: AppointmentStatus[] }>;

export type AppointmentStatusFilter = keyof typeof APPOINTMENT_STATUS_FILTERS;
export const appointmentStatusFilterKeys = Object.keys(
  APPOINTMENT_STATUS_FILTERS
) as AppointmentStatusFilter[];

export type AppointmentFilters = {
  q: string;
  status: AppointmentStatusFilter | "";
  from: string;
  to: string;
  specialistId: string;
  serviceId: string;
};

export function appointmentFilterWhere(
  filters: AppointmentFilters,
  timezone: string
): Prisma.AppointmentWhereInput {
  const where: Prisma.AppointmentWhereInput = {};
  const text = filters.q.trim();
  if (text) {
    const client = clientTextSearch(text);
    where.OR = [
      { publicNumber: { contains: text, mode: "insensitive" } },
      ...(client ? [{ client }] : [])
    ];
  }
  if (filters.status) where.status = { in: APPOINTMENT_STATUS_FILTERS[filters.status].statuses };
  const period = periodWhere(filters.from, filters.to, timezone);
  if (period) where.startsAtUtc = period;
  if (filters.specialistId) where.specialistId = filters.specialistId;
  if (filters.serviceId) where.serviceId = filters.serviceId;
  return where;
}

export type LeadFilters = {
  q: string;
  status: LeadStatus | "";
  source: string;
  from: string;
  to: string;
};

export function leadFilterWhere(filters: LeadFilters, timezone: string): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = {};
  const text = filters.q.trim();
  if (text) {
    const client = clientTextSearch(text);
    where.OR = [
      { publicNumber: { contains: text, mode: "insensitive" } },
      { comment: { contains: text, mode: "insensitive" } },
      ...(client ? [{ client }] : [])
    ];
  }
  if (filters.status) where.status = filters.status;
  if (filters.source) where.source = filters.source;
  const period = periodWhere(filters.from, filters.to, timezone);
  if (period) where.createdAt = period;
  return where;
}

import type { AppointmentStatus, LeadStatus } from "@prisma/client/index";
import { leadTransitions } from "@/domain/crm/lead-flow";
import { ConflictError } from "@/lib/errors";

const appointmentTransitions: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING_CONFIRMATION: ["CONFIRMED", "CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"],
  CONFIRMED: ["ARRIVED", "NO_SHOW", "CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC", "RESCHEDULED"],
  ARRIVED: ["COMPLETED"],
  COMPLETED: [],
  NO_SHOW: [],
  CANCELLED_BY_CLIENT: [],
  CANCELLED_BY_CLINIC: [],
  RESCHEDULED: ["CONFIRMED"]
};

export function assertAppointmentTransition(from: AppointmentStatus, to: AppointmentStatus) {
  if (!appointmentTransitions[from].includes(to)) {
    throw new ConflictError(`Переход записи ${from} -> ${to} недоступен`);
  }
}

// Перенести можно только активную (не завершённую и не отменённую) запись.
const reschedulableStatuses: AppointmentStatus[] = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "RESCHEDULED"
];

export function assertAppointmentReschedulable(from: AppointmentStatus) {
  if (!reschedulableStatuses.includes(from)) {
    throw new ConflictError(`Запись в статусе ${from} нельзя перенести`);
  }
}

export function assertLeadTransition(from: LeadStatus, to: LeadStatus) {
  if (!leadTransitions[from].includes(to)) {
    throw new ConflictError(`Переход заявки ${from} -> ${to} недоступен`);
  }
}

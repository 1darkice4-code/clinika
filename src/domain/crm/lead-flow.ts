import type { LeadStatus } from "@prisma/client/index";

/** Заявка ещё в работе: по ней можно звонить, записывать или отказать. */
export const OPEN_LEAD_STATUSES: LeadStatus[] = ["NEW", "IN_PROGRESS", "NO_CONTACT", "WAITING_FOR_CLIENT"];

/**
 * Допустимые переходы заявки. Из любого рабочего статуса можно сразу записать
 * клиента или зафиксировать отказ — без обязательного шага «В работе».
 */
export const leadTransitions: Record<LeadStatus, LeadStatus[]> = {
  NEW: ["IN_PROGRESS", "NO_CONTACT", "WAITING_FOR_CLIENT", "BOOKED", "DECLINED", "SPAM"],
  IN_PROGRESS: ["NO_CONTACT", "WAITING_FOR_CLIENT", "BOOKED", "DECLINED", "SPAM"],
  NO_CONTACT: ["IN_PROGRESS", "WAITING_FOR_CLIENT", "BOOKED", "DECLINED", "SPAM"],
  WAITING_FOR_CLIENT: ["IN_PROGRESS", "NO_CONTACT", "BOOKED", "DECLINED"],
  BOOKED: ["CLOSED"],
  DECLINED: ["IN_PROGRESS", "CLOSED"],
  SPAM: ["IN_PROGRESS", "CLOSED"],
  CLOSED: []
};

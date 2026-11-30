/** Услугу без исполнителя нельзя записать ни на сайте, ни в CRM. */
export function isUnbookable(service: { isActive: boolean; requiresResourceId: string | null; specialistIds: string[] }) {
  return service.isActive && !service.requiresResourceId && service.specialistIds.length === 0;
}

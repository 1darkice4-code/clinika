import type { ClientPackageStatus } from "@prisma/client/index";

export type PackageState = "ACTIVE" | "USED_UP" | "EXPIRED" | "CANCELLED";

export function packageRemaining(totalSessions: number, usedSessions: number): number {
  return Math.max(0, totalSessions - usedSessions);
}

export function packageState(input: {
  status: ClientPackageStatus;
  totalSessions: number;
  usedSessions: number;
  expiresAt: Date | null;
  now: Date;
}): PackageState {
  if (input.status === "CANCELLED") return "CANCELLED";
  if (input.status === "COMPLETED" || input.usedSessions >= input.totalSessions) return "USED_UP";
  if (input.expiresAt && input.now > input.expiresAt) return "EXPIRED";
  return "ACTIVE";
}

/** Цена одного сеанса абонемента — для зарплаты и выручки по визитам. */
export function sessionValue(price: number, totalSessions: number): number {
  return totalSessions > 0 ? Math.round(price / totalSessions) : 0;
}

/**
 * Цена абонемента: для 4, 6 и 10 сеансов — цена курса из прайса (CRM «Цены»), для
 * остальных услуг и количеств — разовая цена × количество; администратор может изменить.
 */
export function suggestedPackagePrice(input: {
  sessions: number;
  singlePrice: number | null;
  coursePrices?: { four: number | null; six: number | null; ten: number | null } | null;
}): number | null {
  const course = input.coursePrices;
  if (course) {
    if (input.sessions === 4 && course.four) return course.four;
    if (input.sessions === 6 && course.six) return course.six;
    if (input.sessions === 10 && course.ten) return course.ten;
  }
  return input.singlePrice === null ? null : input.singlePrice * input.sessions;
}

/** Срок действия по умолчанию: 2 месяца на сеанс, не меньше 6 и не больше 24 месяцев. */
export function defaultPackageExpiry(purchasedAt: Date, sessions: number): Date {
  const months = Math.min(24, Math.max(6, sessions * 2));
  const expiry = new Date(purchasedAt);
  expiry.setUTCMonth(expiry.getUTCMonth() + months);
  return expiry;
}

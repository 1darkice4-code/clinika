import type { ClientPackageStatus } from "@prisma/client/index";
import { LASER_SERVICES } from "@/domain/service/current-price-list";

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
 * Цена курса из действующего прайса лазера (4, 6 или 10 сеансов). Для остальных
 * услуг и количеств — разовая цена × количество; администратор может изменить.
 */
export function suggestedPackagePrice(input: {
  serviceSlug: string;
  sessions: number;
  singlePrice: number | null;
}): number | null {
  const laser = LASER_SERVICES.find((zone) => zone.slug === input.serviceSlug);
  if (laser) {
    if (input.sessions === 4) return laser.prices.four;
    if (input.sessions === 6) return laser.prices.six;
    if (input.sessions === 10) return laser.prices.ten;
    return laser.prices.one * input.sessions;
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

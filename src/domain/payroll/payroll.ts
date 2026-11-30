import { sessionValue } from "@/domain/package/client-package";

/** Стоимость оказанного визита: цена минус скидка, а визит по абонементу — цена одного сеанса абонемента. */
export function visitValue(input: {
  priceAtBooking: number | null;
  discountAmount: number;
  package?: { price: number; totalSessions: number } | null;
}): number {
  if (input.package) return sessionValue(input.package.price, input.package.totalSessions);
  return Math.max(0, (input.priceAtBooking ?? 0) - Math.max(0, input.discountAmount));
}

export function payrollLine(input: {
  commissionPercent: number;
  salaryFixed: number;
  revenue: number;
}) {
  const commission = Math.round((input.revenue * input.commissionPercent) / 100);
  return { commission, total: commission + input.salaryFixed };
}

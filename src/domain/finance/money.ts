import type { ExpenseCategory, PaymentKind, PaymentMethod } from "@prisma/client/index";

export type MoneyPayment = {
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  voidedAt?: Date | null;
};

export type MoneyExpense = {
  category: ExpenseCategory;
  amount: number;
};

export const PAYMENT_METHODS = [
  "CASH",
  "CARD",
  "TRANSFER",
  "ONLINE",
  "CERTIFICATE",
  "OTHER"
] as const;

export const EXPENSE_CATEGORIES = [
  "RENT",
  "SALARY",
  "MARKETING",
  "CONSUMABLES",
  "EQUIPMENT",
  "UTILITIES",
  "TAXES",
  "OTHER"
] as const;

function isCounted(payment: { voidedAt?: Date | null }) {
  return !payment.voidedAt;
}

/** Сколько клиент фактически заплатил: платежи минус возвраты, без отменённых операций. */
export function netPaid(
  payments: readonly Pick<MoneyPayment, "kind" | "amount" | "voidedAt">[]
): number {
  return payments.reduce((sum, payment) => {
    if (!isCounted(payment)) return sum;
    return payment.kind === "REFUND" ? sum - payment.amount : sum + payment.amount;
  }, 0);
}

/** Сумма к оплате за визит: цена минус скидка. Визит по абонементу уже оплачен абонементом. */
export function appointmentCharge(input: {
  priceAtBooking: number | null;
  discountAmount: number;
  coveredByPackage: boolean;
}): number {
  if (input.coveredByPackage) return 0;
  return Math.max(0, (input.priceAtBooking ?? 0) - Math.max(0, input.discountAmount));
}

export type PaymentState = "FREE" | "PAID" | "PARTIAL" | "UNPAID" | "OVERPAID";

export type AppointmentBalance = {
  charge: number;
  paid: number;
  /** Положительное — клиент должен, отрицательное — переплата. */
  due: number;
  state: PaymentState;
};

export function appointmentBalance(input: {
  priceAtBooking: number | null;
  discountAmount: number;
  coveredByPackage: boolean;
  payments: readonly Pick<MoneyPayment, "kind" | "amount" | "voidedAt">[];
}): AppointmentBalance {
  const charge = appointmentCharge(input);
  const paid = netPaid(input.payments);
  const due = charge - paid;
  let state: PaymentState;
  if (charge === 0 && paid === 0) state = "FREE";
  else if (due === 0) state = "PAID";
  else if (due < 0) state = "OVERPAID";
  else if (paid > 0) state = "PARTIAL";
  else state = "UNPAID";
  return { charge, paid, due, state };
}

/** Чистые поступления по способам оплаты (возвраты вычитаются из своего способа). */
export function totalsByMethod(payments: readonly MoneyPayment[]): Record<PaymentMethod, number> {
  const totals = Object.fromEntries(PAYMENT_METHODS.map((method) => [method, 0])) as Record<
    PaymentMethod,
    number
  >;
  for (const payment of payments) {
    if (!isCounted(payment)) continue;
    totals[payment.method] += payment.kind === "REFUND" ? -payment.amount : payment.amount;
  }
  return totals;
}

export type ProfitAndLoss = {
  revenue: number;
  refunds: number;
  net: number;
  expenses: number;
  profit: number;
  expensesByCategory: Record<ExpenseCategory, number>;
};

export function profitAndLoss(input: {
  payments: readonly Pick<MoneyPayment, "kind" | "amount" | "voidedAt">[];
  expenses: readonly MoneyExpense[];
}): ProfitAndLoss {
  let revenue = 0;
  let refunds = 0;
  for (const payment of input.payments) {
    if (!isCounted(payment)) continue;
    if (payment.kind === "REFUND") refunds += payment.amount;
    else revenue += payment.amount;
  }
  const expensesByCategory = Object.fromEntries(
    EXPENSE_CATEGORIES.map((category) => [category, 0])
  ) as Record<ExpenseCategory, number>;
  let expenses = 0;
  for (const expense of input.expenses) {
    expenses += expense.amount;
    expensesByCategory[expense.category] += expense.amount;
  }
  const net = revenue - refunds;
  return { revenue, refunds, net, expenses, profit: net - expenses, expensesByCategory };
}

export function averageCheck(total: number, count: number): number {
  return count > 0 ? Math.round(total / count) : 0;
}

/** «12 345 ₽»; отрицательные суммы — со знаком минус. */
export function formatRub(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "−" : "";
  return `${sign}${Math.abs(rounded).toLocaleString("ru-RU")} ₽`;
}

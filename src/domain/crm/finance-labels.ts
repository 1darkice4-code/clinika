import type {
  ClientPackageStatus,
  DiscountType,
  ExpenseCategory,
  PaymentKind,
  PaymentMethod,
  StockMovementReason
} from "@prisma/client/index";
import type { PaymentState } from "@/domain/finance/money";
import type { PackageState } from "@/domain/package/client-package";
import type { StockStatus } from "@/domain/inventory/stock";
import { amber, emerald, rose, sky, slate, violet } from "@/domain/crm/status-labels";

export const paymentMethodLabels = {
  CASH: "Наличные",
  CARD: "Карта",
  TRANSFER: "Перевод",
  ONLINE: "Онлайн",
  CERTIFICATE: "Сертификат",
  OTHER: "Другое"
} satisfies Record<PaymentMethod, string>;

export const paymentKindLabels = {
  PAYMENT: "Оплата",
  REFUND: "Возврат"
} satisfies Record<PaymentKind, string>;

export const expenseCategoryLabels = {
  RENT: "Аренда",
  SALARY: "Зарплата",
  MARKETING: "Реклама",
  CONSUMABLES: "Расходники и препараты",
  EQUIPMENT: "Оборудование",
  UTILITIES: "Коммунальные и связь",
  TAXES: "Налоги",
  OTHER: "Прочее"
} satisfies Record<ExpenseCategory, string>;

export const discountTypeLabels = {
  PERCENT: "Процент",
  FIXED: "Сумма, ₽"
} satisfies Record<DiscountType, string>;

export const packageStatusLabels = {
  ACTIVE: "Активен",
  COMPLETED: "Использован",
  CANCELLED: "Отменён"
} satisfies Record<ClientPackageStatus, string>;

export const packageStateLabels = {
  ACTIVE: "Активен",
  USED_UP: "Использован",
  EXPIRED: "Истёк",
  CANCELLED: "Отменён"
} satisfies Record<PackageState, string>;

export const packageStateClasses = {
  ACTIVE: emerald,
  USED_UP: slate,
  EXPIRED: amber,
  CANCELLED: slate
} satisfies Record<PackageState, string>;

export const paymentStateLabels = {
  FREE: "Без оплаты",
  PAID: "Оплачено",
  PARTIAL: "Частично",
  UNPAID: "Не оплачено",
  OVERPAID: "Переплата"
} satisfies Record<PaymentState, string>;

export const paymentStateClasses = {
  FREE: slate,
  PAID: emerald,
  PARTIAL: amber,
  UNPAID: rose,
  OVERPAID: violet
} satisfies Record<PaymentState, string>;

export const stockReasonLabels = {
  PURCHASE: "Приход",
  PROCEDURE: "На процедуру",
  WRITE_OFF: "Списание",
  CORRECTION: "Корректировка"
} satisfies Record<StockMovementReason, string>;

export const stockStatusLabels = {
  OUT: "Нет в наличии",
  LOW: "Заканчивается",
  OK: "В наличии"
} satisfies Record<StockStatus, string>;

export const stockStatusClasses = {
  OUT: rose,
  LOW: amber,
  OK: emerald
} satisfies Record<StockStatus, string>;

export const paymentKindClasses = {
  PAYMENT: emerald,
  REFUND: sky
} satisfies Record<PaymentKind, string>;

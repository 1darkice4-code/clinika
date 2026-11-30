import type { DiscountType } from "@prisma/client/index";

export type PromoRule = {
  discountType: DiscountType;
  discountValue: number;
  validFrom: Date | null;
  validTo: Date | null;
  maxUses: number | null;
  onlyNewClients: boolean;
  isActive: boolean;
};

export const PROMO_CODE_PATTERN = /^[A-ZА-ЯЁ0-9_-]{3,32}$/;

export function normalizePromoCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

/** Скидка в рублях: процент округляется до рубля, скидка не больше цены. */
export function promoDiscount(
  price: number,
  rule: Pick<PromoRule, "discountType" | "discountValue">
): number {
  if (price <= 0) return 0;
  const raw =
    rule.discountType === "PERCENT"
      ? Math.round((price * rule.discountValue) / 100)
      : rule.discountValue;
  return Math.min(price, Math.max(0, raw));
}

export type PromoCheck = { ok: true } | { ok: false; reason: string };

export function checkPromo(
  rule: PromoRule,
  context: { now: Date; usedCount: number; isNewClient: boolean }
): PromoCheck {
  if (!rule.isActive) return { ok: false, reason: "Промокод выключен" };
  if (rule.validFrom && context.now < rule.validFrom)
    return { ok: false, reason: "Промокод ещё не действует" };
  if (rule.validTo && context.now > rule.validTo)
    return { ok: false, reason: "Срок действия промокода истёк" };
  if (rule.maxUses !== null && context.usedCount >= rule.maxUses) {
    return { ok: false, reason: "Лимит использований промокода исчерпан" };
  }
  if (rule.onlyNewClients && !context.isNewClient) {
    return { ok: false, reason: "Промокод только для новых клиентов" };
  }
  return { ok: true };
}

export function describePromo(rule: Pick<PromoRule, "discountType" | "discountValue">): string {
  return rule.discountType === "PERCENT"
    ? `−${rule.discountValue}%`
    : `−${rule.discountValue.toLocaleString("ru-RU")} ₽`;
}

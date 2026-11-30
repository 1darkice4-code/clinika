import type { PaymentKind, PaymentMethod } from "@prisma/client/index";

/**
 * Подарочный сертификат. Продажа — обычная оплата (наличные, карта…) с этим сертификатом:
 * это выручка в момент продажи. Погашение — оплата визита способом «Сертификат»: она закрывает
 * долг по визиту, но в выручку не входит, иначе деньги посчитались бы дважды.
 */
export type CertificateState = "ACTIVE" | "USED" | "EXPIRED" | "CANCELLED";

export const certificateStateLabels: Record<CertificateState, string> = {
  ACTIVE: "Действует",
  USED: "Использован",
  EXPIRED: "Истёк",
  CANCELLED: "Отменён"
};

type CertificatePayment = {
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  voidedAt?: Date | null;
};

/** Остаток: номинал минус погашения (способ «Сертификат»), без отменённых платежей. */
export function certificateBalance(
  amount: number,
  payments: readonly CertificatePayment[]
): number {
  const redeemed = payments.reduce((sum, payment) => {
    if (payment.voidedAt || payment.method !== "CERTIFICATE") return sum;
    return payment.kind === "REFUND" ? sum - payment.amount : sum + payment.amount;
  }, 0);
  return amount - redeemed;
}

export function certificateState(
  certificate: { cancelledAt: Date | null; expiresAt: Date },
  balance: number,
  now: Date = new Date()
): CertificateState {
  if (certificate.cancelledAt) return "CANCELLED";
  if (balance <= 0) return "USED";
  if (certificate.expiresAt.getTime() < now.getTime()) return "EXPIRED";
  return "ACTIVE";
}

/** Без похожих символов (0/O, 1/I/L), чтобы номер легко продиктовать по телефону. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateCertificateNumber(random: () => number = Math.random): string {
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += ALPHABET[Math.floor(random() * ALPHABET.length)];
  }
  return `S-${code}`;
}

/** Русские буквы, похожие на латинские: номер с бланка легко набрать ими по ошибке. */
const LOOKALIKES: Record<string, string> = {
  А: "A",
  В: "B",
  С: "C",
  Е: "E",
  Н: "H",
  К: "K",
  М: "M",
  Р: "P",
  Т: "T",
  Х: "X",
  У: "Y"
};

/** «s-ab3cde», «S AB3CDE», «ab3cde» и «АВ3СDЕ» (кириллицей) — всё это «S-AB3CDE». */
export function normalizeCertificateNumber(value: string): string {
  const compact = [...value.toUpperCase()]
    .map((char) => LOOKALIKES[char] ?? char)
    .join("")
    .replace(/[^A-Z0-9]/g, "");
  const code = compact.length === 7 && compact.startsWith("S") ? compact.slice(1) : compact;
  return `S-${code}`;
}

/** Погашения не входят в выручку: деньги за сертификат получены при продаже. */
export function isRevenuePayment(payment: { method: PaymentMethod }): boolean {
  return payment.method !== "CERTIFICATE";
}

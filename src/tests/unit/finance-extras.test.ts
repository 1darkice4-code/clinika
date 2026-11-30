import { describe, expect, it } from "vitest";
import { breakdown, percent } from "@/domain/analytics/month-report";
import { toExcelCsv } from "@/domain/finance/accountant-export";
import {
  certificateBalance,
  certificateState,
  generateCertificateNumber,
  isRevenuePayment,
  normalizeCertificateNumber
} from "@/domain/finance/gift-certificate";

describe("month analytics helpers", () => {
  it("groups visits by name with counts and sums, biggest first", () => {
    const rows = breakdown(
      [
        { name: "Подмышки", value: 1490 },
        { name: "Голени", value: 2690 },
        { name: "Подмышки", value: 1043 }
      ],
      (item) => item.name,
      (item) => item.value
    );
    expect(rows).toEqual([
      { name: "Голени", count: 1, value: 2690 },
      { name: "Подмышки", count: 2, value: 2533 }
    ]);
  });

  it("returns percentages only when there is a base", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBeNull();
  });
});

describe("accountant CSV", () => {
  it("opens in Russian Excel: BOM, semicolons, quoted text", () => {
    const csv = toExcelCsv([{ Клиент: "Иванова; Анна", Сумма: "1490" }], ["Клиент", "Сумма"]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("Клиент;Сумма");
    expect(csv).toContain('"Иванова; Анна";1490');
  });
});

describe("gift certificates", () => {
  const redemption = (
    amount: number,
    extra: Partial<{ kind: "PAYMENT" | "REFUND"; voidedAt: Date }> = {}
  ) => ({
    kind: "PAYMENT" as const,
    method: "CERTIFICATE" as const,
    amount,
    ...extra
  });

  it("counts only live redemptions against the balance", () => {
    const payments = [
      { kind: "PAYMENT" as const, method: "CASH" as const, amount: 5000 },
      redemption(1500),
      redemption(1000, { voidedAt: new Date() }),
      redemption(500)
    ];
    expect(certificateBalance(5000, payments)).toBe(3000);
  });

  it("is cancelled, used, expired or active — in that order", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const live = { cancelledAt: null, expiresAt: new Date("2026-12-31T00:00:00Z") };
    const past = { cancelledAt: null, expiresAt: new Date("2026-11-01T00:00:00Z") };
    expect(certificateState(live, 5000, now)).toBe("ACTIVE");
    expect(certificateState(live, 0, now)).toBe("USED");
    expect(certificateState(past, 5000, now)).toBe("EXPIRED");
    expect(certificateState(past, 0, now)).toBe("USED");
    expect(certificateState({ ...live, cancelledAt: now }, 5000, now)).toBe("CANCELLED");
  });

  it("issues numbers without look-alike characters", () => {
    let seed = 0;
    const number = generateCertificateNumber(() => (seed += 0.37) % 1);
    expect(number).toMatch(/^S-[A-HJKMNP-Z2-9]{6}$/);
    for (let index = 0; index < 200; index += 1) {
      expect(generateCertificateNumber()).not.toMatch(/[01OIL]/);
    }
  });

  it("reads a number however the administrator typed it", () => {
    expect(normalizeCertificateNumber("s-ab3cde")).toBe("S-AB3CDE");
    expect(normalizeCertificateNumber(" S AB3CDE ")).toBe("S-AB3CDE");
    expect(normalizeCertificateNumber("ab3cde")).toBe("S-AB3CDE");
    // Код, который сам начинается на S, без префикса.
    expect(normalizeCertificateNumber("sab3cd")).toBe("S-SAB3CD");
    expect(normalizeCertificateNumber("ssab3cd")).toBe("S-SAB3CD");
    // Похожие русские буквы: А, В, С, Е — кириллица.
    expect(normalizeCertificateNumber("АВ3СDЕ")).toBe("S-AB3CDE");
  });

  it("keeps redemptions out of revenue", () => {
    expect(isRevenuePayment({ method: "CASH" })).toBe(true);
    expect(isRevenuePayment({ method: "CERTIFICATE" })).toBe(false);
  });
});

import { afterAll, describe, expect, it } from "vitest";
import { cancelCertificate, sellCertificate } from "@/domain/finance/gift-certificate.service";
import { buildAccountantExport } from "@/domain/finance/accountant-export";
import {
  allocateAdvance,
  recordPayment,
  voidPayment,
  type PaymentInput
} from "@/domain/finance/payment.service";
import { formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

// Продажа, погашение, остаток и отмена сертификата — на настоящей БД.
describe.skipIf(!process.env.DATABASE_URL)("gift certificates", () => {
  const timezone = "Asia/Chita";
  const phones = ["+79997600001", "+79997600002"];
  const clientIds: string[] = [];
  const expiresOn = formatDateInTimezone(new Date(Date.now() + 180 * 86_400_000), timezone);

  afterAll(async () => {
    await prisma.payment.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.giftCertificate.deleteMany({ where: { buyerClientId: { in: clientIds } } });
    await prisma.appointment.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
  });

  async function people() {
    if (clientIds.length === 0) {
      const created = await Promise.all(
        phones.map((phone, index) =>
          prisma.client.create({
            data: {
              firstName: index ? "Получатель" : "Покупатель",
              lastName: "Сертификат",
              phone,
              normalizedPhone: phone
            }
          })
        )
      );
      clientIds.push(...created.map((client) => client.id));
    }
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const service = await prisma.service.findFirstOrThrow({
      where: { slug: "cosmetologist-consultation" }
    });
    const visit = await prisma.appointment.create({
      data: {
        publicNumber: `A-G${Math.random().toString(36).slice(2, 9).toUpperCase()}`,
        clientId: clientIds[1]!,
        serviceId: service.id,
        startsAtUtc: new Date("2031-06-10T02:00:00Z"),
        endsAtUtc: new Date("2031-06-10T02:30:00Z"),
        clinicTimezone: timezone,
        priceAtBooking: 4000,
        status: "CONFIRMED",
        creationMethod: "ADMIN"
      }
    });
    return { staff, buyerId: clientIds[0]!, recipientId: clientIds[1]!, visit };
  }

  const redeem = (input: Partial<PaymentInput> & { clientId: string }, userId: string) =>
    prisma.$transaction((tx) =>
      recordPayment(
        tx,
        { kind: "PAYMENT", method: "CERTIFICATE", amount: 0, paidOn: "", comment: "", ...input },
        userId,
        timezone
      )
    );

  it("sells as revenue, redeems against visits and cancels only unused", async () => {
    const { staff, buyerId, recipientId, visit } = await people();
    const certificate = await sellCertificate(
      {
        buyerClientId: buyerId,
        amount: 5000,
        recipientName: "Анна",
        expiresOn,
        method: "CASH",
        comment: ""
      },
      staff.id,
      timezone
    );
    expect(certificate.number).toMatch(/^S-[A-Z2-9]{6}$/);
    const sale = await prisma.payment.findFirstOrThrow({
      where: { giftCertificateId: certificate.id }
    });
    expect(sale).toMatchObject({
      clientId: buyerId,
      method: "CASH",
      amount: 5000,
      kind: "PAYMENT"
    });
    // Оплату за сертификат отдельно не отменить — только вместе с сертификатом.
    await expect(
      prisma.$transaction((tx) => voidPayment(tx, sale.id, "ошибка", staff.id))
    ).rejects.toThrow(/отмените сам сертификат/);

    // Номер набран как попало — всё равно находится.
    const used = await redeem(
      {
        clientId: recipientId,
        appointmentId: visit.id,
        amount: 3000,
        giftCertificateNumber: ` ${certificate.number.slice(2).toLowerCase()} `
      },
      staff.id
    );
    expect(used.giftCertificateId).toBe(certificate.id);

    await expect(
      redeem(
        { clientId: recipientId, amount: 2500, giftCertificateNumber: certificate.number },
        staff.id
      )
    ).rejects.toThrow(/осталось 2000/);
    await expect(redeem({ clientId: recipientId, amount: 100 }, staff.id)).rejects.toThrow(/номер/);
    await expect(
      redeem(
        {
          clientId: recipientId,
          amount: 100,
          kind: "REFUND",
          giftCertificateNumber: certificate.number
        },
        staff.id
      )
    ).rejects.toThrow(/Возврат/);
    await expect(
      redeem({ clientId: recipientId, amount: 100, giftCertificateNumber: "S-NOPE22" }, staff.id)
    ).rejects.toThrow(/не найден/);

    // Пока есть погашения, отменить нельзя; отменили погашение — можно, продажа тоже отменится.
    await expect(cancelCertificate(certificate.id, "передумали", staff.id)).rejects.toThrow(
      /уже оплачивали/
    );
    await prisma.$transaction((tx) => voidPayment(tx, used.id, "ошибка", staff.id));
    await cancelCertificate(certificate.id, "передумали", staff.id);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: sale.id } })).voidedAt
    ).not.toBeNull();
    await expect(
      redeem(
        { clientId: recipientId, amount: 100, giftCertificateNumber: certificate.number },
        staff.id
      )
    ).rejects.toThrow(/отменён/);
  });

  it("treats a certificate payment without a visit as an advance", async () => {
    const { staff, buyerId, recipientId, visit } = await people();
    const certificate = await sellCertificate(
      {
        buyerClientId: buyerId,
        amount: 2000,
        recipientName: "",
        expiresOn,
        method: "TRANSFER",
        comment: ""
      },
      staff.id,
      timezone
    );
    const sale = await prisma.payment.findFirstOrThrow({
      where: { giftCertificateId: certificate.id }
    });
    const advance = await redeem(
      { clientId: recipientId, amount: 1500, giftCertificateNumber: certificate.number },
      staff.id
    );
    await expect(
      prisma.$transaction((tx) => allocateAdvance(tx, sale.id, visit.id, staff.id))
    ).rejects.toThrow(/Это не аванс/);
    const allocated = await prisma.$transaction((tx) =>
      allocateAdvance(tx, advance.id, visit.id, staff.id)
    );
    expect(allocated.appointmentId).toBe(visit.id);

    // Бухгалтеру видно, где продажа, а где оплата сертификатом.
    const today = formatDateInTimezone(new Date(), timezone);
    const { csv } = await buildAccountantExport("payments", today, today, timezone);
    expect(csv).toContain(`Продажа сертификата ${certificate.number}`);
    expect(csv).toContain(`(сертификатом ${certificate.number})`);
  });

  it("does not let two simultaneous redemptions overdraw the balance", async () => {
    const { staff, buyerId, recipientId } = await people();
    const certificate = await sellCertificate(
      {
        buyerClientId: buyerId,
        amount: 5000,
        recipientName: "",
        expiresOn,
        method: "CARD",
        comment: ""
      },
      staff.id,
      timezone
    );
    const results = await Promise.allSettled(
      [1, 2].map(() =>
        redeem(
          { clientId: recipientId, amount: 3000, giftCertificateNumber: certificate.number },
          staff.id
        )
      )
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(String(failed.reason)).toMatch(/осталось 2000/);
  });

  it("refuses expired certificates and past expiry dates", async () => {
    const { staff, buyerId, recipientId } = await people();
    await expect(
      sellCertificate(
        {
          buyerClientId: buyerId,
          amount: 1000,
          recipientName: "",
          expiresOn: "2020-01-01",
          method: "CASH",
          comment: ""
        },
        staff.id,
        timezone
      )
    ).rejects.toThrow(/прошёл/);
    const certificate = await sellCertificate(
      {
        buyerClientId: buyerId,
        amount: 1000,
        recipientName: "",
        expiresOn,
        method: "CASH",
        comment: ""
      },
      staff.id,
      timezone
    );
    await prisma.giftCertificate.update({
      where: { id: certificate.id },
      data: { expiresAt: new Date(Date.now() - 86_400_000) }
    });
    await expect(
      redeem(
        { clientId: recipientId, amount: 500, giftCertificateNumber: certificate.number },
        staff.id
      )
    ).rejects.toThrow(/истёк/);
  });
});

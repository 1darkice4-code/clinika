import { Prisma } from "@prisma/client/index";
import { z } from "zod";
import { writeAudit } from "@/domain/audit/audit.service";
import { endOfLocalDay } from "@/domain/finance/period";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  certificateBalance,
  certificateState,
  generateCertificateNumber,
  normalizeCertificateNumber
} from "./gift-certificate";

type Db = Prisma.TransactionClient;

export const sellCertificateSchema = z.object({
  buyerClientId: z.string().min(1, "Выберите покупателя"),
  amount: z.number().int().positive("Номинал больше нуля").max(1_000_000),
  recipientName: z.string().trim().max(120).optional().or(z.literal("")),
  /** Последний день действия «ГГГГ-ММ-ДД» по времени клиники. */
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Укажите срок действия"),
  method: z.enum(["CASH", "CARD", "TRANSFER", "ONLINE", "OTHER"]),
  comment: z.string().trim().max(500).optional().or(z.literal(""))
});

export type SellCertificateInput = z.infer<typeof sellCertificateSchema>;

/** Продажа: сертификат и оплата за него (это выручка дня продажи). */
export async function sellCertificate(
  input: SellCertificateInput,
  userId: string,
  timezone: string
) {
  const expiresAt = endOfLocalDay(input.expiresOn, timezone);
  if (expiresAt.getTime() <= Date.now()) throw new ValidationError("Срок действия уже прошёл");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const buyer = await tx.client.findFirst({
          where: { id: input.buyerClientId, deletedAt: null }
        });
        if (!buyer) throw new NotFoundError("Покупатель не найден");
        const certificate = await tx.giftCertificate.create({
          data: {
            number: generateCertificateNumber(),
            amount: input.amount,
            buyerClientId: buyer.id,
            recipientName: input.recipientName || null,
            expiresAt,
            comment: input.comment || null,
            createdByUserId: userId
          }
        });
        await tx.payment.create({
          data: {
            clientId: buyer.id,
            giftCertificateId: certificate.id,
            kind: "PAYMENT",
            method: input.method,
            amount: input.amount,
            comment: `Продажа сертификата ${certificate.number}`,
            createdByUserId: userId
          }
        });
        await writeAudit({
          tx,
          userId,
          action: "certificate.sell",
          entityType: "GiftCertificate",
          entityId: certificate.id,
          description: `Продан сертификат ${certificate.number} на ${input.amount} ₽`
        });
        return certificate;
      });
    } catch (error) {
      // Совпал номер — пробуем другой.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
  throw new ConflictError("Не удалось выдать номер сертификата, попробуйте ещё раз");
}

/**
 * Сертификат для погашения по номеру — строка блокируется до конца транзакции, чтобы два
 * погашения одновременно не ушли в минус.
 */
export async function lockCertificateForRedemption(tx: Db, rawNumber: string, amount: number) {
  const number = normalizeCertificateNumber(rawNumber);
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "GiftCertificate" WHERE "number" = ${number} FOR UPDATE`;
  if (locked.length === 0) throw new NotFoundError(`Сертификат ${number} не найден`);
  const certificate = await tx.giftCertificate.findUniqueOrThrow({
    where: { id: locked[0]!.id },
    include: { payments: true }
  });
  const balance = certificateBalance(certificate.amount, certificate.payments);
  const state = certificateState(certificate, balance);
  if (state === "CANCELLED") throw new ConflictError(`Сертификат ${number} отменён`);
  if (state === "EXPIRED") throw new ConflictError(`Срок сертификата ${number} истёк`);
  if (state === "USED") throw new ConflictError(`Сертификат ${number} уже использован`);
  if (amount > balance) {
    throw new ValidationError(`На сертификате ${number} осталось ${balance} ₽`);
  }
  return certificate;
}

/** Отменить сертификат без погашений: продажа отменяется (деньги вернули покупателю). */
export async function cancelCertificate(id: string, reason: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const certificate = await tx.giftCertificate.findUnique({
      where: { id },
      include: { payments: true }
    });
    if (!certificate) throw new NotFoundError("Сертификат не найден");
    if (certificate.cancelledAt) throw new ConflictError("Сертификат уже отменён");
    const redeemed = certificate.payments.some(
      (payment) => payment.method === "CERTIFICATE" && !payment.voidedAt
    );
    if (redeemed) {
      throw new ConflictError("Сертификатом уже оплачивали визиты — сначала отмените эти оплаты");
    }
    const now = new Date();
    await tx.payment.updateMany({
      where: { giftCertificateId: id, voidedAt: null },
      data: { voidedAt: now, voidReason: `Сертификат отменён: ${reason}` }
    });
    await tx.giftCertificate.update({ where: { id }, data: { cancelledAt: now } });
    await writeAudit({
      tx,
      userId,
      action: "certificate.cancel",
      entityType: "GiftCertificate",
      entityId: id,
      description: `Сертификат ${certificate.number} отменён: ${reason}`
    });
  });
}

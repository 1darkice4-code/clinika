import type { Prisma } from "@prisma/client/index";
import { z } from "zod";
import { writeAudit } from "@/domain/audit/audit.service";
import { lockCertificateForRedemption } from "@/domain/finance/gift-certificate.service";
import { PAYMENT_METHODS } from "@/domain/finance/money";
import { localDateTimeToUtc } from "@/lib/date-time";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";

export const paymentSchema = z.object({
  clientId: z.string().min(1),
  appointmentId: z.string().min(1).nullable().optional(),
  packageId: z.string().min(1).nullable().optional(),
  kind: z.enum(["PAYMENT", "REFUND"]).default("PAYMENT"),
  method: z.enum(PAYMENT_METHODS),
  amount: z.number().int().positive("Сумма должна быть больше нуля").max(10_000_000),
  /** Дата операции «ГГГГ-ММ-ДД» по времени клиники; пусто — сейчас. */
  paidOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  comment: z.string().trim().max(500).optional().or(z.literal("")),
  /** Номер подарочного сертификата — для оплаты способом «Сертификат». */
  giftCertificateNumber: z.string().trim().max(32).optional().or(z.literal(""))
});

export type PaymentInput = z.infer<typeof paymentSchema>;
type Db = Prisma.TransactionClient;

export async function recordPayment(tx: Db, input: PaymentInput, userId: string, timezone: string) {
  const client = await tx.client.findFirst({ where: { id: input.clientId, deletedAt: null } });
  if (!client) throw new NotFoundError("Клиент не найден");
  if (input.appointmentId) {
    const appointment = await tx.appointment.findFirst({
      where: { id: input.appointmentId, deletedAt: null }
    });
    if (!appointment) throw new NotFoundError("Запись не найдена");
    if (appointment.clientId !== client.id)
      throw new ConflictError("Запись принадлежит другому клиенту");
  }
  if (input.packageId) {
    const clientPackage = await tx.clientPackage.findUnique({ where: { id: input.packageId } });
    if (!clientPackage) throw new NotFoundError("Абонемент не найден");
    if (clientPackage.clientId !== client.id)
      throw new ConflictError("Абонемент принадлежит другому клиенту");
  }
  // Оплата сертификатом: проверяем номер, срок и остаток под блокировкой строки сертификата.
  let giftCertificateId: string | null = null;
  if (input.method === "CERTIFICATE") {
    if (input.kind === "REFUND") throw new ValidationError("Возврат на сертификат не поддерживается");
    if (!input.giftCertificateNumber) throw new ValidationError("Укажите номер сертификата");
    giftCertificateId = (await lockCertificateForRedemption(tx, input.giftCertificateNumber, input.amount)).id;
  }
  const today = new Date();
  const paidAt = input.paidOn ? localDateTimeToUtc(input.paidOn, "12:00", timezone) : today;
  if (paidAt.getTime() > today.getTime() + 24 * 60 * 60 * 1000) {
    throw new ValidationError("Дата оплаты не может быть в будущем");
  }

  const payment = await tx.payment.create({
    data: {
      clientId: client.id,
      appointmentId: input.appointmentId ?? null,
      packageId: input.packageId ?? null,
      giftCertificateId,
      kind: input.kind,
      method: input.method,
      amount: input.amount,
      paidAt,
      comment: input.comment || null,
      createdByUserId: userId
    }
  });
  await writeAudit({
    tx,
    userId,
    action: input.kind === "REFUND" ? "payment.refund" : "payment.create",
    entityType: "Payment",
    entityId: payment.id,
    description: `${input.kind === "REFUND" ? "Возврат" : "Оплата"} ${input.amount} ₽`,
    afterJson: {
      amount: input.amount,
      method: input.method,
      appointmentId: input.appointmentId ?? null
    }
  });
  return payment;
}

export async function voidPayment(tx: Db, id: string, reason: string, userId: string) {
  const payment = await tx.payment.findUnique({ where: { id } });
  if (!payment) throw new NotFoundError("Платёж не найден");
  if (payment.voidedAt) throw new ConflictError("Платёж уже отменён");
  if (payment.giftCertificateId && payment.method !== "CERTIFICATE") {
    throw new ConflictError("Это оплата за сертификат — отмените сам сертификат в разделе «Сертификаты»");
  }
  const updated = await tx.payment.update({
    where: { id },
    data: { voidedAt: new Date(), voidReason: reason }
  });
  await writeAudit({
    tx,
    userId,
    action: "payment.void",
    entityType: "Payment",
    entityId: id,
    description: `Платёж ${payment.amount} ₽ отменён: ${reason}`
  });
  return updated;
}

/**
 * Зачесть аванс (оплату клиента без записи и абонемента) в визит того же клиента.
 * Сумма платежа не делится: если аванс больше долга по визиту, по визиту будет переплата.
 */
export async function allocateAdvance(tx: Db, paymentId: string, appointmentId: string, userId: string) {
  const payment = await tx.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new NotFoundError("Платёж не найден");
  if (payment.voidedAt) throw new ConflictError("Платёж отменён");
  // Оплата за сертификат — не аванс; оплата сертификатом без визита — аванс, её можно зачесть.
  const certificateSale = Boolean(payment.giftCertificateId) && payment.method !== "CERTIFICATE";
  if (payment.kind !== "PAYMENT" || payment.appointmentId || payment.packageId || certificateSale) {
    throw new ConflictError("Это не аванс: платёж уже относится к записи, абонементу или сертификату");
  }
  const appointment = await tx.appointment.findFirst({
    where: { id: appointmentId, deletedAt: null },
    select: { id: true, clientId: true, publicNumber: true }
  });
  if (!appointment) throw new NotFoundError("Запись не найдена");
  if (appointment.clientId !== payment.clientId) {
    throw new ConflictError("Аванс другого клиента нельзя зачесть в эту запись");
  }
  const updated = await tx.payment.update({ where: { id: paymentId }, data: { appointmentId } });
  await writeAudit({
    tx,
    userId,
    action: "payment.allocate",
    entityType: "Payment",
    entityId: paymentId,
    description: `Аванс ${payment.amount} ₽ зачтён в запись ${appointment.publicNumber}`
  });
  return updated;
}

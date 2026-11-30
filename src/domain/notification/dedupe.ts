import { Prisma, type NotificationChannel } from "@prisma/client/index";
import { prisma } from "@/lib/prisma";

/** Неудачная отправка повторяется до трёх раз, не чаще раза в 30 минут. */
const MAX_ATTEMPTS = 3;
const RETRY_AFTER_MS = 30 * 60_000;

/**
 * Занять отправку по уникальному ключу: новая запись журнала (PENDING) или повтор неудачной.
 * `null` — сообщение уже отправлено, отправляется параллельно или попытки исчерпаны.
 */
export async function claimNotification(
  dedupeKey: string,
  data: {
    channel: NotificationChannel;
    eventType: string;
    text: string;
    clientId?: string | null;
    appointmentId?: string | null;
    recipient?: string | null;
  }
) {
  try {
    return await prisma.notification.create({
      data: {
        dedupeKey,
        channel: data.channel,
        recipient: data.recipient ?? null,
        clientId: data.clientId ?? null,
        appointmentId: data.appointmentId ?? null,
        eventType: data.eventType,
        payloadJson: { text: data.text },
        status: "PENDING",
        attempts: 1
      }
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002")
      throw error;
    const retried = await prisma.notification.updateMany({
      where: {
        dedupeKey,
        status: "FAILED",
        attempts: { lt: MAX_ATTEMPTS },
        updatedAt: { lt: new Date(Date.now() - RETRY_AFTER_MS) }
      },
      data: { status: "PENDING", attempts: { increment: 1 }, payloadJson: { text: data.text } }
    });
    return retried.count ? prisma.notification.findUnique({ where: { dedupeKey } }) : null;
  }
}

export async function markNotificationSent(id: string) {
  return prisma.notification.update({
    where: { id },
    data: { status: "SENT", sentAt: new Date(), lastError: null }
  });
}

export async function markNotificationFailed(
  id: string,
  error: unknown,
  status: "FAILED" | "CANCELLED" = "FAILED"
) {
  return prisma.notification.update({
    where: { id },
    data: {
      status,
      lastError: error instanceof Error ? error.message.slice(0, 500) : "send failed"
    }
  });
}

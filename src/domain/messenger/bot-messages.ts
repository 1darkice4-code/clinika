import { Prisma, type NotificationChannel } from "@prisma/client/index";
import { CLINIC_CONTACTS } from "@/config/clinic";
import {
  botVisitReminderText,
  courseReminderText,
  hasAnyReviewLink,
  parseReviewLinks,
  reviewRequestText
} from "@/domain/retention/messages";
import { loadRetention } from "@/domain/retention/retention.service";
import { decryptSecret } from "@/lib/crypto";
import { formatClinicDateTime, formatDateInTimezone } from "@/lib/date-time";
import { log } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { activeChats, type ActiveChat } from "./client-link";
import { platformSchema, type MessengerPlatform } from "./platform";
import { messengerErrorStatus, sendBotReply } from "./transport";

/**
 * Автосообщения клиентам через бота клиники (Telegram, MAX): напоминание о визите,
 * просьба об отзыве и приглашение на следующий сеанс курса. Каждый тип включает владелец
 * в «Настройках». Сообщения уходят только тем, у кого есть связь с чатом бота, и только
 * днём по времени клиники. Повтор исключает уникальный `Notification.dedupeKey`.
 */

/** Окно отправки по времени клиники: с 11:00 до 20:00. */
export const SEND_FROM_HOUR = 11;
export const SEND_UNTIL_HOUR = 20;
/** Приглашение на курс — только если срок подошёл не раньше чем 14 дней назад. */
export const INVITE_MAX_OVERDUE_DAYS = 14;
/** Отзыв просим не чаще раза в полгода и только за визиты последних трёх дней. */
export const REVIEW_REPEAT_DAYS = 180;
export const REVIEW_WINDOW_DAYS = 3;
const MAX_ATTEMPTS = 3;
const RETRY_AFTER_MS = 30 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export function localHour(now: Date, timezone: string): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      hourCycle: "h23"
    }).format(now)
  );
}

export function sendWindowOpen(now: Date, timezone: string): boolean {
  const hour = localHour(now, timezone);
  return hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR;
}

/** Просьба об отзыве: визит был до сегодняшнего дня клиники и не раньше окна. */
export function reviewDue(visitStartsAt: Date, now: Date, timezone: string): boolean {
  return (
    formatDateInTimezone(visitStartsAt, timezone) < formatDateInTimezone(now, timezone) &&
    now.getTime() - visitStartsAt.getTime() <= REVIEW_WINDOW_DAYS * DAY_MS
  );
}

export function inviteDue(daysOverdue: number): boolean {
  return daysOverdue >= 0 && daysOverdue <= INVITE_MAX_OVERDUE_DAYS;
}

type Outcome = "sent" | "skipped" | "failed";

export type BotJobResult = {
  reminders: number;
  reviews: number;
  invites: number;
  failed: number;
  skipped?: "disabled" | "outside-hours" | "no-bot";
};

const channelOf: Record<MessengerPlatform, NotificationChannel> = {
  telegram: "TELEGRAM",
  max: "MAX"
};

/** Занять отправку по ключу: новая запись журнала или повтор неудачной (до трёх попыток). */
async function claim(
  dedupeKey: string,
  data: {
    channel: NotificationChannel;
    clientId: string;
    appointmentId?: string;
    eventType: string;
    text: string;
  }
) {
  try {
    return await prisma.notification.create({
      data: {
        dedupeKey,
        channel: data.channel,
        clientId: data.clientId,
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

async function deliver(input: {
  dedupeKey: string;
  eventType: string;
  chat: ActiveChat;
  token: string;
  clientId: string;
  appointmentId?: string;
  text: string;
}): Promise<Outcome> {
  const claimed = await claim(input.dedupeKey, {
    channel: channelOf[input.chat.platform],
    clientId: input.clientId,
    appointmentId: input.appointmentId,
    eventType: input.eventType,
    text: input.text
  });
  if (!claimed) return "skipped";
  try {
    await sendBotReply(input.chat.platform, input.token, input.chat.chatId, { text: input.text });
    await prisma.notification.update({
      where: { id: claimed.id },
      data: { status: "SENT", sentAt: new Date(), lastError: null }
    });
    return "sent";
  } catch (error) {
    // 403 — клиент заблокировал бота: больше не пишем в этот чат.
    const blocked = messengerErrorStatus(error) === 403;
    if (blocked) {
      await prisma.clientMessenger.update({
        where: { id: input.chat.linkId },
        data: { unsubscribedAt: new Date() }
      });
    }
    await prisma.notification.update({
      where: { id: claimed.id },
      data: {
        status: blocked ? "CANCELLED" : "FAILED",
        lastError: error instanceof Error ? error.message.slice(0, 500) : "send failed"
      }
    });
    return "failed";
  }
}

export async function runBotMessageJobs(now: Date = new Date()): Promise<BotJobResult> {
  const result: BotJobResult = { reminders: 0, reviews: 0, invites: 0, failed: 0 };
  const settings = await prisma.clinicSettings.findFirst();
  if (
    !settings ||
    !(
      settings.botRemindersEnabled ||
      settings.botReviewRequestsEnabled ||
      settings.botCourseInvitesEnabled
    )
  ) {
    return { ...result, skipped: "disabled" };
  }
  const timezone = settings.timezone;
  if (!sendWindowOpen(now, timezone)) return { ...result, skipped: "outside-hours" };

  const bots = await prisma.messengerBot.findMany({ where: { connectedAt: { not: null } } });
  const tokens = new Map<MessengerPlatform, string>();
  for (const bot of bots) {
    const platform = platformSchema.safeParse(bot.platform);
    if (platform.success) tokens.set(platform.data, decryptSecret(bot.tokenEncrypted));
  }
  if (tokens.size === 0) return { ...result, skipped: "no-bot" };

  const retention = await loadRetention(timezone, now);
  const phone = settings.phone || CLINIC_CONTACTS.phone;
  const reviewLinks = parseReviewLinks(settings.reviewLinksJson);

  const reminders = settings.botRemindersEnabled
    ? retention.reminders.filter((item) => item.status === "CONFIRMED")
    : [];
  let reviews =
    settings.botReviewRequestsEnabled && hasAnyReviewLink(reviewLinks)
      ? retention.reviewQueue.filter((item) => reviewDue(item.startsAtUtc, now, timezone))
      : [];
  if (reviews.length > 0) {
    const recentlyAsked = await prisma.appointment.findMany({
      where: {
        clientId: { in: reviews.map((item) => item.clientId) },
        reviewRequestedAt: { gte: new Date(now.getTime() - REVIEW_REPEAT_DAYS * DAY_MS) }
      },
      select: { clientId: true }
    });
    const asked = new Set(recentlyAsked.map((item) => item.clientId));
    reviews = reviews.filter((item) => !asked.has(item.clientId));
  }
  const invites = settings.botCourseInvitesEnabled
    ? retention.courseDue.filter((item) => inviteDue(item.daysOverdue))
    : [];

  const chats = await activeChats([
    ...reminders.map((item) => item.clientId),
    ...reviews.map((item) => item.clientId),
    ...invites.map((item) => item.clientId)
  ]);
  const count = (outcome: Outcome, key: "reminders" | "reviews" | "invites") => {
    if (outcome === "sent") result[key] += 1;
    if (outcome === "failed") result.failed += 1;
  };

  for (const item of reminders) {
    const chat = chats.get(item.clientId);
    const token = chat && tokens.get(chat.platform);
    if (!chat || !token) continue;
    const outcome = await deliver({
      dedupeKey: `reminder:${item.id}`,
      eventType: "bot.reminder",
      chat,
      token,
      clientId: item.clientId,
      appointmentId: item.id,
      text: botVisitReminderText(
        item.client.firstName,
        item.service.name,
        formatClinicDateTime(item.startsAtUtc, timezone),
        phone
      )
    });
    if (outcome === "sent") {
      await prisma.appointment.update({
        where: { id: item.id },
        data: { reminderSentAt: new Date() }
      });
    }
    count(outcome, "reminders");
  }

  for (const item of reviews) {
    const chat = chats.get(item.clientId);
    const token = chat && tokens.get(chat.platform);
    if (!chat || !token) continue;
    const outcome = await deliver({
      dedupeKey: `review:${item.id}`,
      eventType: "bot.review_request",
      chat,
      token,
      clientId: item.clientId,
      appointmentId: item.id,
      text: reviewRequestText(item.client.firstName, reviewLinks)
    });
    if (outcome === "sent") {
      await prisma.appointment.update({
        where: { id: item.id },
        data: { reviewRequestedAt: new Date() }
      });
    }
    count(outcome, "reviews");
  }

  for (const item of invites) {
    const chat = chats.get(item.clientId);
    const token = chat && tokens.get(chat.platform);
    if (!chat || !token) continue;
    const outcome = await deliver({
      dedupeKey: `course:${item.clientId}:${item.serviceId}:${item.lastVisitAt.toISOString().slice(0, 10)}`,
      eventType: "bot.course_invite",
      chat,
      token,
      clientId: item.clientId,
      text: courseReminderText(item.client.firstName, item.serviceName)
    });
    count(outcome, "invites");
  }

  if (result.reminders + result.reviews + result.invites + result.failed > 0) {
    log("info", "Bot messages sent", { ...result });
  }
  return result;
}

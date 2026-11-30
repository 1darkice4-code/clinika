import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client/index";
import { decryptSecret, encryptSecret, sha256 } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { messengerLabels, messengerLink, platformSchema, type MessengerPlatform } from "./platform";

/**
 * Связь клиента с чатом бота клиники — для напоминаний, просьб об отзыве и приглашений на курс.
 * Связь появляется, когда клиент записался через бота или нажал «Напомнить в Telegram / MAX»
 * после записи на сайте. Идентификатор чата хранится зашифрованным.
 */

type Db = Prisma.TransactionClient | typeof prisma;

function signature(publicNumber: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("AUTH_SECRET должен содержать не менее 32 символов");
  return createHmac("sha256", secret)
    .update(`reminder:${publicNumber}`)
    .digest("base64url")
    .slice(0, 16);
}

/**
 * Параметр `?start=` для ссылки в бота: номер записи и подпись. Telegram разрешает
 * до 64 символов из [A-Za-z0-9_-].
 */
export function reminderStartPayload(publicNumber: string): string {
  return `r_${publicNumber}_${signature(publicNumber)}`;
}

/** Номер записи из параметра старта или `null`, если подпись не сходится. */
export function parseReminderPayload(payload: string | undefined | null): string | null {
  const match = /^r_(A-[A-Z0-9_-]{8})_([A-Za-z0-9_-]{16})$/.exec(payload ?? "");
  if (!match) return null;
  const [, publicNumber, presented] = match;
  const expected = Buffer.from(signature(publicNumber!));
  const actual = Buffer.from(presented!);
  return actual.length === expected.length && timingSafeEqual(actual, expected)
    ? publicNumber!
    : null;
}

export function isStopCommand(text: string | undefined): boolean {
  return /^\/?(stop|стоп|отписаться)$/i.test((text ?? "").trim());
}

export function chatHash(platform: MessengerPlatform, chatId: string): string {
  return sha256(`${platform}:${chatId}`);
}

export async function linkClientMessenger(
  db: Db,
  input: { clientId: string; platform: MessengerPlatform; chatId: string }
) {
  const hash = chatHash(input.platform, input.chatId);
  // Один чат — один клиент: если из этого чата записали другого человека, связь переходит к нему.
  return db.clientMessenger.upsert({
    where: { platform_chatIdHash: { platform: input.platform, chatIdHash: hash } },
    update: { clientId: input.clientId, unsubscribedAt: null, linkedAt: new Date() },
    create: {
      clientId: input.clientId,
      platform: input.platform,
      chatIdEncrypted: encryptSecret(input.chatId),
      chatIdHash: hash
    }
  });
}

/** Ссылка «Напомнить о визите» с сайта: привязать чат к клиенту записи. */
export async function linkReminderChat(
  platform: MessengerPlatform,
  chatId: string,
  payload: string | undefined
): Promise<boolean> {
  const publicNumber = parseReminderPayload(payload);
  if (!publicNumber) return false;
  const appointment = await prisma.appointment.findUnique({
    where: { publicNumber },
    select: { clientId: true, deletedAt: true }
  });
  if (!appointment || appointment.deletedAt) return false;
  await linkClientMessenger(prisma, { clientId: appointment.clientId, platform, chatId });
  return true;
}

export async function unsubscribeChat(platform: MessengerPlatform, chatId: string) {
  return prisma.clientMessenger.updateMany({
    where: { platform, chatIdHash: chatHash(platform, chatId), unsubscribedAt: null },
    data: { unsubscribedAt: new Date() }
  });
}

export type ActiveChat = { linkId: string; platform: MessengerPlatform; chatId: string };

/** Последний активный чат каждого клиента. */
export async function activeChats(clientIds: readonly string[]): Promise<Map<string, ActiveChat>> {
  if (clientIds.length === 0) return new Map();
  const links = await prisma.clientMessenger.findMany({
    where: { clientId: { in: [...clientIds] }, unsubscribedAt: null },
    orderBy: { linkedAt: "desc" }
  });
  const result = new Map<string, ActiveChat>();
  for (const link of links) {
    const platform = platformSchema.safeParse(link.platform);
    if (!platform.success || result.has(link.clientId)) continue;
    result.set(link.clientId, {
      linkId: link.id,
      platform: platform.data,
      chatId: decryptSecret(link.chatIdEncrypted)
    });
  }
  return result;
}

/** Кнопки «Напомнить в Telegram / MAX» после записи на сайте — по подключённым ботам. */
export async function reminderLinks(publicNumber: string) {
  const bots = await prisma.messengerBot.findMany({
    where: { connectedAt: { not: null } },
    select: { platform: true, username: true }
  });
  return bots.flatMap((bot) => {
    const platform = platformSchema.safeParse(bot.platform);
    if (!platform.success) return [];
    return [
      {
        platform: platform.data,
        label: messengerLabels[platform.data],
        url: `${messengerLink(platform.data, bot.username)}?start=${reminderStartPayload(publicNumber)}`
      }
    ];
  });
}

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/messenger/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/domain/messenger/transport")>()),
  sendBotReply: vi.fn()
}));

import { Prisma } from "@prisma/client/index";
import { runBotMessageJobs } from "@/domain/messenger/bot-messages";
import { linkClientMessenger } from "@/domain/messenger/client-link";
import { sendBotReply } from "@/domain/messenger/transport";
import { encryptSecret } from "@/lib/crypto";
import { addDaysToDateKey, formatDateInTimezone, localDateTimeToUtc } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const send = vi.mocked(sendBotReply);
const DAY_MS = 24 * 60 * 60_000;

// Автосообщения через бота на настоящей БД; сам мессенджер подменён.
describe.skipIf(!process.env.DATABASE_URL)("bot messages", () => {
  const phones = [
    "+7 (999) 730-00-01",
    "+7 (999) 730-00-02",
    "+7 (999) 730-00-03",
    "+7 (999) 730-00-04"
  ];
  const normalized = phones.map((phone) => `+7${phone.replace(/\D/g, "").slice(1)}`);
  const ids: Record<string, string> = {};
  let restoreSettings: () => Promise<unknown> = async () => {};
  let restoreBot: () => Promise<unknown> = async () => {};
  let now = new Date();

  beforeAll(async () => {
    const settings = await prisma.clinicSettings.findFirstOrThrow();
    restoreSettings = () =>
      prisma.clinicSettings.update({
        where: { id: settings.id },
        data: {
          botRemindersEnabled: settings.botRemindersEnabled,
          botReviewRequestsEnabled: settings.botReviewRequestsEnabled,
          botCourseInvitesEnabled: settings.botCourseInvitesEnabled,
          reviewLinksJson:
            settings.reviewLinksJson === null ? Prisma.DbNull : settings.reviewLinksJson
        }
      });
    await prisma.clinicSettings.update({
      where: { id: settings.id },
      data: {
        botRemindersEnabled: true,
        botReviewRequestsEnabled: true,
        botCourseInvitesEnabled: true,
        reviewLinksJson: {
          yandex: "https://yandex.ru/maps/org/test",
          twoGis: null,
          prodoctorov: null
        }
      }
    });
    const existingBot = await prisma.messengerBot.findUnique({ where: { platform: "telegram" } });
    if (!existingBot) {
      await prisma.messengerBot.create({
        data: {
          platform: "telegram",
          username: "siyanie_test_bot",
          tokenEncrypted: encryptSecret("123456:test-token-for-integration-tests"),
          webhookSecretHash: "test",
          connectedAt: new Date()
        }
      });
      restoreBot = () => prisma.messengerBot.delete({ where: { platform: "telegram" } });
    }

    const timezone = settings.timezone;
    const today = formatDateInTimezone(new Date(), timezone);
    now = localDateTimeToUtc(today, "12:00", timezone);
    const laser = await prisma.service.findFirstOrThrow({
      where: { slug: "laser-abdomen" }
    });
    const consultation = await prisma.service.findFirstOrThrow({
      where: { slug: "cosmetologist-consultation" }
    });

    const makeClient = (index: number, name: string) =>
      prisma.client.create({
        data: { firstName: name, phone: phones[index]!, normalizedPhone: normalized[index]! }
      });
    const makeVisit = (
      clientId: string,
      serviceId: string,
      startsAtUtc: Date,
      status: "CONFIRMED" | "COMPLETED"
    ) =>
      prisma.appointment.create({
        data: {
          publicNumber: `A-T${Math.random().toString(36).slice(2, 9).toUpperCase()}`,
          clientId,
          serviceId,
          startsAtUtc,
          endsAtUtc: new Date(startsAtUtc.getTime() + 30 * 60_000),
          clinicTimezone: timezone,
          priceAtBooking: 1000,
          status,
          creationMethod: "ADMIN"
        }
      });

    const reminderClient = await makeClient(0, "Тест Напоминание");
    const reviewClient = await makeClient(1, "Тест Отзыв");
    const courseClient = await makeClient(2, "Тест Курс");
    const blockedClient = await makeClient(3, "Тест Блок");
    ids.reminderClient = reminderClient.id;
    ids.reviewClient = reviewClient.id;
    ids.courseClient = courseClient.id;
    ids.blockedClient = blockedClient.id;

    const tomorrow = addDaysToDateKey(today, 1);
    ids.reminderVisit = (
      await makeVisit(
        reminderClient.id,
        consultation.id,
        localDateTimeToUtc(tomorrow, "15:00", timezone),
        "CONFIRMED"
      )
    ).id;
    ids.reviewVisit = (
      await makeVisit(
        reviewClient.id,
        consultation.id,
        localDateTimeToUtc(addDaysToDateKey(today, -1), "10:00", timezone),
        "COMPLETED"
      )
    ).id;
    await makeVisit(
      courseClient.id,
      laser.id,
      new Date(now.getTime() - (laser.repeatIntervalDays ?? 42) * DAY_MS),
      "COMPLETED"
    );
    ids.blockedVisit = (
      await makeVisit(
        blockedClient.id,
        consultation.id,
        localDateTimeToUtc(tomorrow, "16:00", timezone),
        "CONFIRMED"
      )
    ).id;

    await linkClientMessenger(prisma, {
      clientId: reminderClient.id,
      platform: "telegram",
      chatId: "9000001"
    });
    await linkClientMessenger(prisma, {
      clientId: reviewClient.id,
      platform: "telegram",
      chatId: "9000002"
    });
    await linkClientMessenger(prisma, {
      clientId: courseClient.id,
      platform: "telegram",
      chatId: "9000003"
    });
    await linkClientMessenger(prisma, {
      clientId: blockedClient.id,
      platform: "telegram",
      chatId: "9000004"
    });
  });

  afterAll(async () => {
    const clientIds = Object.entries(ids)
      .filter(([key]) => key.endsWith("Client"))
      .map(([, id]) => id);
    await prisma.notification.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.clientMessenger.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.appointment.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
    await restoreSettings();
    await restoreBot();
  });

  it("sends a reminder, a review request and a course invite once", async () => {
    send.mockImplementation(async (_platform, _token, chatId) => {
      if (chatId === "9000004") {
        throw Object.assign(new Error("Telegram отклонил токен или действие."), {
          upstreamStatus: 403
        });
      }
    });

    const first = await runBotMessageJobs(now);
    expect(first).toMatchObject({ reminders: 1, reviews: 1, invites: 1, failed: 1 });
    const chats = send.mock.calls.map((call) => call[2]).sort();
    expect(chats).toEqual(["9000001", "9000002", "9000003", "9000004"]);
    const reminderText = send.mock.calls.find((call) => call[2] === "9000001")![3].text;
    expect(reminderText).toContain("Тест Напоминание");
    expect(reminderText).toContain("15:00");

    const reminder = await prisma.appointment.findUniqueOrThrow({
      where: { id: ids.reminderVisit }
    });
    expect(reminder.reminderSentAt).not.toBeNull();
    const review = await prisma.appointment.findUniqueOrThrow({ where: { id: ids.reviewVisit } });
    expect(review.reviewRequestedAt).not.toBeNull();
    const sent = await prisma.notification.findMany({
      where: { clientId: { in: [ids.reminderClient!, ids.reviewClient!, ids.courseClient!] } }
    });
    expect(sent.map((item) => item.status)).toEqual(["SENT", "SENT", "SENT"]);

    // Клиент заблокировал бота: чат отвязан, сообщение отменено.
    const blockedLink = await prisma.clientMessenger.findFirstOrThrow({
      where: { clientId: ids.blockedClient }
    });
    expect(blockedLink.unsubscribedAt).not.toBeNull();
    const blocked = await prisma.notification.findFirstOrThrow({
      where: { clientId: ids.blockedClient }
    });
    expect(blocked.status).toBe("CANCELLED");

    send.mockClear();
    const second = await runBotMessageJobs(new Date(now.getTime() + 5 * 60_000));
    expect(second).toMatchObject({ reminders: 0, reviews: 0, invites: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it("stays quiet at night", async () => {
    send.mockClear();
    const night = new Date(now.getTime() + 10 * 60 * 60_000); // 22:00 по Чите
    expect(await runBotMessageJobs(night)).toMatchObject({ skipped: "outside-hours" });
    expect(send).not.toHaveBeenCalled();
  });
});

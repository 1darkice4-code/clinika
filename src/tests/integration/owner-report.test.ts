import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/notification/telegram.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/domain/notification/telegram.service")>()),
  sendTelegramMessage: vi.fn(async () => "1")
}));

import { isoWeekday } from "@/domain/analytics/utilization";
import { sendTelegramMessage } from "@/domain/notification/telegram.service";
import { runOwnerReports } from "@/domain/reports/owner-report";
import { encryptSecret } from "@/lib/crypto";
import { addDaysToDateKey, formatDateInTimezone, localDateTimeToUtc } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

const send = vi.mocked(sendTelegramMessage);

// Отчёт владельцу на настоящей БД; Telegram подменён.
describe.skipIf(!process.env.DATABASE_URL)("owner report", () => {
  let restore: () => Promise<unknown> = async () => {};
  let timezone = "Asia/Chita";
  let monday = "";
  const keys: string[] = [];

  beforeAll(async () => {
    const settings = await prisma.clinicSettings.findFirstOrThrow();
    timezone = settings.timezone;
    restore = () =>
      prisma.clinicSettings.update({
        where: { id: settings.id },
        data: {
          ownerReportChatId: settings.ownerReportChatId,
          ownerDailyReportEnabled: settings.ownerDailyReportEnabled,
          ownerWeeklyReportEnabled: settings.ownerWeeklyReportEnabled,
          telegramBotTokenEncrypted: settings.telegramBotTokenEncrypted
        }
      });
    await prisma.clinicSettings.update({
      where: { id: settings.id },
      data: {
        ownerReportChatId: "555000111",
        ownerDailyReportEnabled: true,
        ownerWeeklyReportEnabled: true,
        telegramBotTokenEncrypted:
          settings.telegramBotTokenEncrypted ??
          encryptSecret("123456:owner-report-test-token-000000")
      }
    });
    // Ближайший понедельник в будущем — чтобы не задеть настоящие отметки отчётов.
    let day = addDaysToDateKey(formatDateInTimezone(new Date(), timezone), 400);
    while (isoWeekday(day) !== 1) day = addDaysToDateKey(day, 1);
    monday = day;
    keys.push(
      `owner-report:daily:${monday}`,
      `owner-report:weekly:${addDaysToDateKey(monday, -7)}`
    );
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { dedupeKey: { in: keys } } });
    await restore();
  });

  it("sends the daily and weekly report once on Monday evening", async () => {
    send.mockClear();
    const evening = localDateTimeToUtc(monday, "21:30", timezone);
    expect(await runOwnerReports(evening)).toMatchObject({ daily: true, weekly: true });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls.every((call) => call[0].chatId === "555000111")).toBe(true);
    const texts = send.mock.calls.map((call) => call[0].text);
    expect(texts.some((text) => text.includes("итоги дня"))).toBe(true);
    expect(texts.some((text) => text.includes("неделя"))).toBe(true);
    const logged = await prisma.notification.findMany({ where: { dedupeKey: { in: keys } } });
    expect(logged.map((item) => item.status)).toEqual(["SENT", "SENT"]);

    send.mockClear();
    expect(await runOwnerReports(new Date(evening.getTime() + 10 * 60_000))).toMatchObject({
      daily: false,
      weekly: false
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("waits for the evening and for Monday", async () => {
    send.mockClear();
    const tuesdayAfternoon = localDateTimeToUtc(addDaysToDateKey(monday, 1), "15:00", timezone);
    expect(await runOwnerReports(tuesdayAfternoon)).toMatchObject({ daily: false, weekly: false });
    expect(send).not.toHaveBeenCalled();
  });
});

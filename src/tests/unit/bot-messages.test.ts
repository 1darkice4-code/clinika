import { describe, expect, it } from "vitest";
import { inviteDue, localHour, reviewDue, sendWindowOpen } from "@/domain/messenger/bot-messages";
import {
  isStopCommand,
  parseReminderPayload,
  reminderStartPayload
} from "@/domain/messenger/client-link";
import { parseBotEvent } from "@/domain/messenger/transport";

process.env.AUTH_SECRET ??= "unit-test-secret-with-at-least-32-characters";
const TZ = "Asia/Chita";

describe("reminder link from the site", () => {
  it("signs the appointment number and fits Telegram start parameters", () => {
    const payload = reminderStartPayload("A-AB_C-12D");
    expect(payload.length).toBeLessThanOrEqual(64);
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(parseReminderPayload(payload)).toBe("A-AB_C-12D");
  });

  it("rejects a forged or foreign payload", () => {
    const payload = reminderStartPayload("A-AB_C-12D");
    expect(parseReminderPayload(payload.replace("A-AB_C-12D", "A-ZZZZZZZZ"))).toBeNull();
    expect(
      parseReminderPayload(payload.slice(0, -1) + (payload.endsWith("A") ? "B" : "A"))
    ).toBeNull();
    expect(parseReminderPayload("promo")).toBeNull();
    expect(parseReminderPayload(undefined)).toBeNull();
  });

  it("understands stop words", () => {
    expect(isStopCommand("стоп")).toBe(true);
    expect(isStopCommand(" /stop ")).toBe(true);
    expect(isStopCommand("Отписаться")).toBe(true);
    expect(isStopCommand("стоп-кран")).toBe(false);
  });
});

describe("bot start events", () => {
  it("passes the start parameter from Telegram and MAX", () => {
    expect(
      parseBotEvent("telegram", {
        update_id: 7,
        message: { chat: { id: 42, type: "private" }, text: "/start r_A-AB_C-12D_xxxxxxxxxxxxxxxx" }
      })
    ).toMatchObject({ userId: "42", text: "/start r_A-AB_C-12D_xxxxxxxxxxxxxxxx" });
    expect(
      parseBotEvent("max", {
        update_type: "bot_started",
        timestamp: 1,
        user: { user_id: 9 },
        payload: "r_A-AB_C-12D_xxxxxxxxxxxxxxxx"
      })
    ).toMatchObject({ userId: "9", text: "/start r_A-AB_C-12D_xxxxxxxxxxxxxxxx" });
    expect(
      parseBotEvent("max", { update_type: "bot_started", timestamp: 2, user: { user_id: 9 } })
    ).toMatchObject({ text: "/start" });
  });
});

describe("when the bot writes", () => {
  it("writes only from 11:00 to 20:00 clinic time", () => {
    expect(localHour(new Date("2026-12-01T02:00:00Z"), TZ)).toBe(11);
    expect(sendWindowOpen(new Date("2026-12-01T01:59:00Z"), TZ)).toBe(false);
    expect(sendWindowOpen(new Date("2026-12-01T02:00:00Z"), TZ)).toBe(true);
    expect(sendWindowOpen(new Date("2026-12-01T10:59:00Z"), TZ)).toBe(true);
    expect(sendWindowOpen(new Date("2026-12-01T11:00:00Z"), TZ)).toBe(false);
  });

  it("asks for a review the next clinic day within three days", () => {
    const now = new Date("2026-12-02T03:00:00Z"); // 2 декабря, 12:00 по Чите
    expect(reviewDue(new Date("2026-12-02T01:00:00Z"), now, TZ)).toBe(false); // сегодня
    expect(reviewDue(new Date("2026-12-01T05:00:00Z"), now, TZ)).toBe(true); // вчера
    expect(reviewDue(new Date("2026-11-27T05:00:00Z"), now, TZ)).toBe(false); // давно
  });

  it("invites to the next course session within two weeks after the due date", () => {
    expect(inviteDue(-1)).toBe(false);
    expect(inviteDue(0)).toBe(true);
    expect(inviteDue(14)).toBe(true);
    expect(inviteDue(15)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { dueAtFromInput } from "@/domain/task/task.service";
import { toTaskView } from "@/domain/task/task-view";

const timezone = "Asia/Chita"; // UTC+9

function task(dueAt: Date | null, status: "OPEN" | "DONE" = "OPEN") {
  return {
    id: "t1",
    clientId: null,
    leadId: null,
    appointmentId: null,
    assignedUserId: "u1",
    createdByUserId: "u1",
    title: "Перезвонить",
    description: null,
    dueAt,
    status,
    createdAt: new Date(),
    updatedAt: new Date(),
    assignedUser: { id: "u1", name: "Администратор" },
    client: null,
    lead: null,
    appointment: null
  };
}

describe("task due date", () => {
  it("stores a date without time as the end of that clinic day", () => {
    expect(dueAtFromInput("2026-12-01", undefined, timezone)?.toISOString()).toBe("2026-12-01T14:59:00.000Z");
  });

  it("stores an exact time in the clinic timezone", () => {
    expect(dueAtFromInput("2026-12-01", "18:30", timezone)?.toISOString()).toBe("2026-12-01T09:30:00.000Z");
  });

  it("allows a task without a due date but not a time without a date", () => {
    expect(dueAtFromInput(undefined, undefined, timezone)).toBeNull();
    expect(() => dueAtFromInput(undefined, "10:00", timezone)).toThrow();
  });
});

describe("task view", () => {
  const now = new Date("2026-12-01T03:00:00.000Z"); // 12:00 in Chita

  it("labels a whole-day task due today without a time and keeps it on time", () => {
    const view = toTaskView(task(dueAtFromInput("2026-12-01", undefined, timezone)), timezone, now);
    expect(view.dueLabel).toBe("сегодня");
    expect(view.dueTime).toBe("");
    expect(view.dueToday).toBe(true);
    expect(view.overdue).toBe(false);
  });

  it("marks an open task with a past due time as overdue", () => {
    const view = toTaskView(task(dueAtFromInput("2026-12-01", "10:00", timezone)), timezone, now);
    expect(view.dueLabel).toBe("сегодня, 10:00");
    expect(view.overdue).toBe(true);
  });

  it("never marks a finished task as overdue", () => {
    const view = toTaskView(task(dueAtFromInput("2026-11-30", undefined, timezone), "DONE"), timezone, now);
    expect(view.dueLabel).toBe("вчера");
    expect(view.overdue).toBe(false);
  });
});

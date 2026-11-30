import type { Prisma, TaskStatus } from "@prisma/client/index";
import { END_OF_DAY } from "@/domain/task/task.service";
import { addDaysKey, zonedDayKey } from "@/lib/week";

export const taskViewInclude = {
  assignedUser: { select: { id: true, name: true } },
  client: { select: { id: true, firstName: true, lastName: true } },
  lead: { select: { id: true, publicNumber: true } },
  appointment: { select: { id: true, startsAtUtc: true, service: { select: { name: true } } } }
} satisfies Prisma.TaskInclude;

type TaskWithLinks = Prisma.TaskGetPayload<{ include: typeof taskViewInclude }>;

/** Задача в виде, готовом для клиентских компонентов (даты уже отформатированы). */
export type TaskView = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  dueLabel: string | null;
  /** Срок в часовом поясе клиники — для формы редактирования. */
  dueDate: string;
  dueTime: string;
  overdue: boolean;
  dueToday: boolean;
  assignee: { id: string; name: string } | null;
  client: { id: string; name: string } | null;
  lead: { id: string; publicNumber: string } | null;
  appointment: { id: string; label: string } | null;
};

function timeOf(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(date);
}

function dayLabel(dayKey: string, todayKey: string) {
  if (dayKey === todayKey) return "сегодня";
  if (dayKey === addDaysKey(todayKey, 1)) return "завтра";
  if (dayKey === addDaysKey(todayKey, -1)) return "вчера";
  return new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", day: "numeric", month: "short" }).format(
    new Date(`${dayKey}T12:00:00.000Z`)
  );
}

export function toTaskView(task: TaskWithLinks, timezone: string, now = new Date()): TaskView {
  const todayKey = zonedDayKey(now, timezone);
  let dueLabel: string | null = null;
  let dueDate = "";
  let dueTime = "";
  if (task.dueAt) {
    dueDate = zonedDayKey(task.dueAt, timezone);
    const time = timeOf(task.dueAt, timezone);
    dueTime = time === END_OF_DAY ? "" : time;
    dueLabel = `${dayLabel(dueDate, todayKey)}${dueTime ? `, ${dueTime}` : ""}`;
  }
  const open = task.status === "OPEN";
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    dueLabel,
    dueDate,
    dueTime,
    overdue: open && task.dueAt !== null && task.dueAt < now,
    dueToday: open && dueDate === todayKey,
    assignee: task.assignedUser,
    client: task.client
      ? { id: task.client.id, name: `${task.client.firstName} ${task.client.lastName ?? ""}`.trim() }
      : null,
    lead: task.lead,
    appointment: task.appointment
      ? {
          id: task.appointment.id,
          label: `${task.appointment.service.name}, ${dayLabel(
            zonedDayKey(task.appointment.startsAtUtc, timezone),
            todayKey
          )} ${timeOf(task.appointment.startsAtUtc, timezone)}`
        }
      : null
  };
}

export type WeeklySchedule = {
  /** 1 = понедельник … 7 = воскресенье, как в WorkSchedule. */
  weekday: number;
  startsAtLocalTime: string;
  endsAtLocalTime: string;
  breaks?: { startsAtLocalTime: string; endsAtLocalTime: string }[];
};

function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
}

/** ISO-день недели для даты «ГГГГ-ММ-ДД»: 1 — понедельник, 7 — воскресенье. */
export function isoWeekday(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** Рабочие минуты по расписанию за набор дат (без учёта разовых блокировок). */
export function scheduledMinutes(
  schedules: readonly WeeklySchedule[],
  dateKeys: readonly string[]
): number {
  let total = 0;
  for (const dateKey of dateKeys) {
    const weekday = isoWeekday(dateKey);
    for (const schedule of schedules) {
      if (schedule.weekday !== weekday) continue;
      const span = toMinutes(schedule.endsAtLocalTime) - toMinutes(schedule.startsAtLocalTime);
      const breaks = (schedule.breaks ?? []).reduce(
        (sum, item) =>
          sum + Math.max(0, toMinutes(item.endsAtLocalTime) - toMinutes(item.startsAtLocalTime)),
        0
      );
      total += Math.max(0, span - breaks);
    }
  }
  return total;
}

/** Занятые минуты внутри окна [from, to). */
export function bookedMinutes(
  appointments: readonly { startsAtUtc: Date; endsAtUtc: Date }[],
  from: Date,
  to: Date
): number {
  return appointments.reduce((sum, item) => {
    const start = Math.max(item.startsAtUtc.getTime(), from.getTime());
    const end = Math.min(item.endsAtUtc.getTime(), to.getTime());
    return sum + Math.max(0, Math.round((end - start) / 60_000));
  }, 0);
}

export function utilization(booked: number, scheduled: number): number | null {
  return scheduled > 0 ? Math.min(1, booked / scheduled) : null;
}

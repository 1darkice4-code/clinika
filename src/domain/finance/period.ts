import { formatDateInTimezone, localDateTimeToUtc } from "@/lib/date-time";

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_KEY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Месяц в часовом поясе клиники, «2026-11». */
export function monthKeyOf(date: Date, timezone: string): string {
  return formatDateInTimezone(date, timezone).slice(0, 7);
}

export function isMonthKey(value: unknown): value is string {
  return typeof value === "string" && MONTH_KEY.test(value);
}

export function isDateKey(value: unknown): value is string {
  return typeof value === "string" && DATE_KEY.test(value);
}

export function parseMonthKey(value: string | undefined | null, fallback: string): string {
  return isMonthKey(value) ? value : fallback;
}

export function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

/** Границы месяца [start, end) в UTC для месяца в часовом поясе клиники. */
export function monthRange(key: string, timezone: string): { startUtc: Date; endUtc: Date } {
  return {
    startUtc: localDateTimeToUtc(`${key}-01`, "00:00", timezone),
    endUtc: localDateTimeToUtc(`${shiftMonth(key, 1)}-01`, "00:00", timezone)
  };
}

/** Границы дня [start, end) в UTC для даты «2026-11-30» в часовом поясе клиники. */
export function dayRange(dateKey: string, timezone: string): { startUtc: Date; endUtc: Date } {
  const [year, month, day] = dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(year!, month! - 1, day! + 1)).toISOString().slice(0, 10);
  return {
    startUtc: localDateTimeToUtc(dateKey, "00:00", timezone),
    endUtc: localDateTimeToUtc(next, "00:00", timezone)
  };
}

const monthNames = [
  "январь",
  "февраль",
  "март",
  "апрель",
  "май",
  "июнь",
  "июль",
  "август",
  "сентябрь",
  "октябрь",
  "ноябрь",
  "декабрь"
];

export function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return `${monthNames[month! - 1]} ${year}`;
}

/** Конец дня по часовому поясу клиники — для «действует до» включительно. */
export function endOfLocalDay(dateKey: string, timezone: string): Date {
  return new Date(dayRange(dateKey, timezone).endUtc.getTime() - 1);
}

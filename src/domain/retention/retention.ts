const DAY_MS = 24 * 60 * 60 * 1000;

export type CompletedVisit = {
  clientId: string;
  serviceId: string;
  serviceName: string;
  startsAtUtc: Date;
  repeatIntervalDays: number | null;
};

export type ScheduledVisit = { clientId: string; serviceId: string };

export type CourseDue = {
  clientId: string;
  serviceId: string;
  serviceName: string;
  lastVisitAt: Date;
  dueAt: Date;
  /** Отрицательное — срок ещё не наступил (через сколько дней). */
  daysOverdue: number;
};

/**
 * Кого пора звать на следующий сеанс курса: последний оказанный визит по услуге
 * плюс интервал услуги. Пропускает клиентов, у которых уже есть будущая запись на
 * эту услугу, и слишком давние визиты (клиент, скорее всего, ушёл — это «потерянные»).
 */
export function dueCourseVisits(input: {
  completed: readonly CompletedVisit[];
  scheduled: readonly ScheduledVisit[];
  now: Date;
  horizonDays?: number;
  maxOverdueDays?: number;
}): CourseDue[] {
  const horizonDays = input.horizonDays ?? 7;
  const maxOverdueDays = input.maxOverdueDays ?? 120;
  const scheduled = new Set(input.scheduled.map((visit) => `${visit.clientId}:${visit.serviceId}`));
  const last = new Map<string, CompletedVisit>();

  for (const visit of input.completed) {
    if (visit.repeatIntervalDays === null || visit.repeatIntervalDays <= 0) continue;
    const key = `${visit.clientId}:${visit.serviceId}`;
    const current = last.get(key);
    if (!current || current.startsAtUtc < visit.startsAtUtc) last.set(key, visit);
  }

  const result: CourseDue[] = [];
  for (const [key, visit] of last) {
    if (scheduled.has(key)) continue;
    const dueAt = new Date(visit.startsAtUtc.getTime() + visit.repeatIntervalDays! * DAY_MS);
    const daysOverdue = Math.floor((input.now.getTime() - dueAt.getTime()) / DAY_MS);
    if (daysOverdue < -horizonDays || daysOverdue > maxOverdueDays) continue;
    result.push({
      clientId: visit.clientId,
      serviceId: visit.serviceId,
      serviceName: visit.serviceName,
      lastVisitAt: visit.startsAtUtc,
      dueAt,
      daysOverdue
    });
  }

  return result.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

export type UpcomingBirthday = {
  clientId: string;
  dateKey: string;
  daysUntil: number;
  age: number;
};

function dateKeyToUtc(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Date.UTC(year!, month! - 1, day!);
}

function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Дни рождения в ближайшие `days` дней (включая сегодня). 29 февраля в невисокосный год — 28-е. */
export function upcomingBirthdays(
  clients: readonly { id: string; birthDate: Date | null }[],
  todayKey: string,
  days: number
): UpcomingBirthday[] {
  const today = dateKeyToUtc(todayKey);
  const todayYear = Number(todayKey.slice(0, 4));
  const result: UpcomingBirthday[] = [];

  for (const client of clients) {
    if (!client.birthDate) continue;
    const birthYear = client.birthDate.getUTCFullYear();
    const month = client.birthDate.getUTCMonth();
    const day = client.birthDate.getUTCDate();

    for (const year of [todayYear, todayYear + 1]) {
      const adjustedDay = month === 1 && day === 29 && !isLeapYear(year) ? 28 : day;
      const occurrence = Date.UTC(year, month, adjustedDay);
      const daysUntil = Math.round((occurrence - today) / DAY_MS);
      if (daysUntil < 0) continue;
      if (daysUntil <= days) {
        result.push({
          clientId: client.id,
          dateKey: new Date(occurrence).toISOString().slice(0, 10),
          daysUntil,
          age: year - birthYear
        });
      }
      break;
    }
  }

  return result.sort((a, b) => a.daysUntil - b.daysUntil);
}

export type LapsedClient = { clientId: string; lastVisitAt: Date; daysSince: number };

/** Клиенты без визитов дольше `afterDays` дней и без будущих записей. */
export function lapsedClients(input: {
  lastVisits: readonly { clientId: string; lastVisitAt: Date }[];
  scheduledClientIds: ReadonlySet<string>;
  now: Date;
  afterDays: number;
  maxDays?: number;
}): LapsedClient[] {
  const maxDays = input.maxDays ?? 730;
  return input.lastVisits
    .filter((visit) => !input.scheduledClientIds.has(visit.clientId))
    .map((visit) => ({
      clientId: visit.clientId,
      lastVisitAt: visit.lastVisitAt,
      daysSince: Math.floor((input.now.getTime() - visit.lastVisitAt.getTime()) / DAY_MS)
    }))
    .filter((visit) => visit.daysSince >= input.afterDays && visit.daysSince <= maxDays)
    .sort((a, b) => a.daysSince - b.daysSince);
}

import { CalendarDays, CalendarOff } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { performerLabel } from "@/domain/appointment/appointment-labels";
import { appointmentStatusClasses } from "@/domain/crm/status-labels";
import { CalendarGrid, type CalendarColumn, type CalendarEvent } from "@/components/admin/calendar-grid";
import { CalendarToolbar } from "@/components/admin/calendar-toolbar";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { localDateTimeToUtc } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";
import {
  addDaysKey,
  clinicTodayKey,
  formatDayHeading,
  formatWeekRange,
  mondayOfWeek,
  weekDateKeys,
  weekdayOfKey,
  zonedDayKey,
  zonedMinutes
} from "@/lib/week";

type Break = { startsAtLocalTime: string; endsAtLocalTime: string };

function parseBreaks(value: Prisma.JsonValue | null): Break[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) =>
    item &&
    typeof item === "object" &&
    "startsAtLocalTime" in item &&
    "endsAtLocalTime" in item &&
    typeof item.startsAtLocalTime === "string" &&
    typeof item.endsAtLocalTime === "string"
      ? [{ startsAtLocalTime: item.startsAtLocalTime, endsAtLocalTime: item.endsAtLocalTime }]
      : []
  );
}

function timeToMinutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return (hour || 0) * 60 + (minute || 0);
}

/** Work interval minus its breaks → one or more shaded ranges. */
function workRangesFor(start: string, end: string, breaks: Break[]): { start: number; end: number }[] {
  const dayStart = timeToMinutes(start);
  const dayEnd = timeToMinutes(end);
  const sorted = breaks
    .map((item) => ({ start: timeToMinutes(item.startsAtLocalTime), end: timeToMinutes(item.endsAtLocalTime) }))
    .sort((a, b) => a.start - b.start);

  const ranges: { start: number; end: number }[] = [];
  let cursor = dayStart;
  for (const brk of sorted) {
    if (brk.start > cursor) ranges.push({ start: cursor, end: Math.min(brk.start, dayEnd) });
    cursor = Math.max(cursor, brk.end);
  }
  if (cursor < dayEnd) ranges.push({ start: cursor, end: dayEnd });
  return ranges;
}

type Range = { start: number; end: number };

const DAY_OFF_TYPES = ["DAY_OFF", "VACATION", "SICK_LEAVE"];
const exceptionNotes: Record<string, string> = {
  DAY_OFF: "Выходной",
  VACATION: "Отпуск",
  SICK_LEAVE: "Больничный",
  CUSTOM_WORKDAY: "Особый график"
};

function formatLongDay(key: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date(`${key}T12:00:00.000Z`));
}

export default async function CalendarPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!can(user, permissions.scheduleRead)) return <AccessDenied />;

  const settings = await prisma.clinicSettings.findFirst({ select: { timezone: true } });
  const timezone = settings?.timezone ?? "Asia/Chita";
  const todayKey = clinicTodayKey(timezone);

  const params = await searchParams;
  // Дублированный query-параметр приходит массивом — берём первую строку.
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const view: "day" | "week" = first(params.view) === "week" ? "week" : "day";
  // `week` — старый параметр ссылок на календарь.
  const dateParam = first(params.date) ?? first(params.week);
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayKey;
  const owner = first(params.owner);

  const specialistScoped = user.roles.includes("SPECIALIST") && !hasPermission(user, permissions.appointmentsWrite);

  // A specialist login that isn't linked to a specialist profile has nothing to show.
  if (specialistScoped && !user.specialistId) {
    return (
      <div>
        <PageHeader icon={CalendarDays} title="Календарь" />
        <div className="mt-6">
          <EmptyState
            icon={CalendarOff}
            title="Учётная запись не привязана к специалисту"
            description="Попросите управляющего связать ваш аккаунт с карточкой специалиста в разделе «Специалисты»."
          />
        </div>
      </div>
    );
  }

  const dayKeys = view === "week" ? weekDateKeys(mondayOfWeek(date)) : [date];
  const rangeStart = localDateTimeToUtc(dayKeys[0], "00:00", timezone);
  const rangeEnd = localDateTimeToUtc(addDaysKey(dayKeys[dayKeys.length - 1], 1), "00:00", timezone);

  const [allSpecialists, allResources] = await Promise.all([
    prisma.specialist.findMany({
      where: { deletedAt: null, ...(specialistScoped ? { id: user.specialistId! } : {}) },
      orderBy: [{ sortOrder: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, position: true, isActive: true }
    }),
    specialistScoped
      ? Promise.resolve([])
      : prisma.resource.findMany({
          where: { deletedAt: null },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: { id: true, name: true, isActive: true }
        })
  ]);

  // Владелец календаря в недельном виде: "s:<id>" — специалист, "r:<id>" — аппарат.
  const ownerResourceId =
    view === "week" && owner?.startsWith("r:") && allResources.some((item) => item.id === owner.slice(2))
      ? owner.slice(2)
      : undefined;
  const ownerSpecialistId = specialistScoped
    ? user.specialistId!
    : view === "week" && owner?.startsWith("s:") && allSpecialists.some((item) => item.id === owner.slice(2))
      ? owner.slice(2)
      : undefined;
  const ownerValue = ownerResourceId ? `r:${ownerResourceId}` : ownerSpecialistId && !specialistScoped ? `s:${ownerSpecialistId}` : undefined;

  const scopeFilter: Prisma.AppointmentWhereInput = ownerResourceId
    ? { resourceId: ownerResourceId }
    : ownerSpecialistId
      ? { specialistId: ownerSpecialistId }
      : {};

  const [appointments, timeBlocks, resourceBlocks, workSchedules, resourceSchedules, exceptions] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        ...scopeFilter,
        deletedAt: null,
        startsAtUtc: { gte: rangeStart, lt: rangeEnd },
        status: { notIn: ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC", "RESCHEDULED"] }
      },
      orderBy: { startsAtUtc: "asc" },
      include: { client: true, service: true, specialist: true, resource: true }
    }),
    ownerResourceId
      ? Promise.resolve([])
      : prisma.timeBlock.findMany({
          where: {
            ...(ownerSpecialistId ? { specialistId: ownerSpecialistId } : {}),
            startsAtUtc: { lt: rangeEnd },
            endsAtUtc: { gt: rangeStart }
          },
          include: { specialist: true }
        }),
    specialistScoped || ownerSpecialistId || (view === "week" && !ownerResourceId)
      ? Promise.resolve([])
      : prisma.resourceTimeBlock.findMany({
          where: {
            ...(ownerResourceId ? { resourceId: ownerResourceId } : {}),
            startsAtUtc: { lt: rangeEnd },
            endsAtUtc: { gt: rangeStart }
          }
        }),
    prisma.workSchedule.findMany({
      where: { isActive: true, ...(ownerSpecialistId ? { specialistId: ownerSpecialistId } : {}) }
    }),
    specialistScoped ? Promise.resolve([]) : prisma.resourceWorkSchedule.findMany({ where: { isActive: true } }),
    prisma.scheduleException.findMany({
      where: {
        ...(ownerSpecialistId ? { specialistId: ownerSpecialistId } : {}),
        date: {
          gte: new Date(`${dayKeys[0]}T00:00:00.000Z`),
          lte: new Date(`${dayKeys[dayKeys.length - 1]}T23:59:59.999Z`)
        }
      }
    })
  ]);

  function specialistDay(specialistId: string, dayKey: string): { ranges: Range[]; note?: string } {
    const exception = exceptions.find(
      (item) => item.specialistId === specialistId && item.date.toISOString().slice(0, 10) === dayKey
    );
    if (exception && DAY_OFF_TYPES.includes(exception.type)) {
      return { ranges: [], note: exceptionNotes[exception.type] };
    }
    if (exception?.type === "CUSTOM_WORKDAY" && exception.startsAtLocalTime && exception.endsAtLocalTime) {
      return {
        ranges: workRangesFor(exception.startsAtLocalTime, exception.endsAtLocalTime, []),
        note: exceptionNotes.CUSTOM_WORKDAY
      };
    }
    const weekday = weekdayOfKey(dayKey);
    return {
      ranges: workSchedules
        .filter((schedule) => schedule.specialistId === specialistId && schedule.weekday === weekday)
        .flatMap((schedule) =>
          workRangesFor(schedule.startsAtLocalTime, schedule.endsAtLocalTime, parseBreaks(schedule.breaksJson))
        )
    };
  }

  function resourceDay(resourceId: string, dayKey: string): Range[] {
    const weekday = weekdayOfKey(dayKey);
    return resourceSchedules
      .filter((schedule) => schedule.resourceId === resourceId && schedule.weekday === weekday)
      .flatMap((schedule) =>
        workRangesFor(schedule.startsAtLocalTime, schedule.endsAtLocalTime, parseBreaks(schedule.breaksJson))
      );
  }

  const columns: CalendarColumn[] = [];
  if (view === "day") {
    // Колонка есть у каждого работающего специалиста и аппарата; отключённые
    // показываются, только если на этот день у них остались записи.
    for (const specialist of allSpecialists) {
      const hasEvents = appointments.some((item) => item.specialistId === specialist.id);
      if (!specialist.isActive && !hasEvents) continue;
      const day = specialistDay(specialist.id, date);
      columns.push({
        key: `s:${specialist.id}`,
        heading: `${specialist.firstName} ${specialist.lastName}`,
        note: day.note ?? specialist.position,
        isToday: false,
        dateKey: date,
        specialistId: specialist.id,
        workRanges: day.ranges,
        showsWorkHours: true
      });
    }
    for (const resource of allResources) {
      const hasEvents = appointments.some((item) => item.resourceId === resource.id);
      if (!resource.isActive && !hasEvents) continue;
      columns.push({
        key: `r:${resource.id}`,
        heading: resource.name,
        note: "Аппарат",
        isToday: false,
        dateKey: date,
        resourceId: resource.id,
        workRanges: resourceDay(resource.id, date),
        showsWorkHours: true
      });
    }
  } else {
    for (const dayKey of dayKeys) {
      const day = ownerSpecialistId ? specialistDay(ownerSpecialistId, dayKey) : null;
      columns.push({
        key: dayKey,
        heading: formatDayHeading(dayKey),
        note: day?.note,
        isToday: dayKey === todayKey,
        dateKey: dayKey,
        specialistId: specialistScoped ? undefined : ownerSpecialistId,
        resourceId: ownerResourceId,
        workRanges: ownerResourceId ? resourceDay(ownerResourceId, dayKey) : (day?.ranges ?? []),
        showsWorkHours: Boolean(ownerResourceId || ownerSpecialistId)
      });
    }
  }
  const columnKeys = new Set(columns.map((column) => column.key));
  const singleOwner = Boolean(ownerResourceId || ownerSpecialistId);

  const events: CalendarEvent[] = [];
  for (const appointment of appointments) {
    const dayKey = zonedDayKey(appointment.startsAtUtc, timezone);
    const endDayKey = zonedDayKey(appointment.endsAtUtc, timezone);
    const base = {
      appointmentId: appointment.id,
      startMinutes: zonedMinutes(appointment.startsAtUtc, timezone),
      endMinutes: endDayKey === dayKey ? zonedMinutes(appointment.endsAtUtc, timezone) : 24 * 60,
      title: `${appointment.client.firstName} ${appointment.client.lastName ?? ""}`.trim(),
      statusClass: appointmentStatusClasses[appointment.status],
      kind: "appointment" as const
    };
    if (view === "week") {
      events.push({
        ...base,
        id: appointment.id,
        columnKey: dayKey,
        subtitle: singleOwner
          ? appointment.service.name
          : `${appointment.service.name} · ${performerLabel(appointment)}`
      });
      continue;
    }
    // В дневном виде запись на аппарат видна и в колонке аппарата, и у назначенного оператора.
    const targets = [
      appointment.resourceId ? `r:${appointment.resourceId}` : null,
      appointment.specialistId ? `s:${appointment.specialistId}` : null
    ].filter((key): key is string => key !== null && columnKeys.has(key));
    for (const columnKey of targets) {
      events.push({
        ...base,
        id: `${appointment.id}-${columnKey}`,
        columnKey,
        subtitle:
          appointment.resourceId && columnKey.startsWith("r:") && !appointment.specialist
            ? `${appointment.service.name} · оператор не назначен`
            : appointment.service.name
      });
    }
  }

  const pushBlock = (
    block: { id: string; startsAtUtc: Date; endsAtUtc: Date; reason: string },
    ownerKey: string,
    ownerName?: string
  ) => {
    // A block can span several days (e.g. a vacation) — render a segment on every visible day.
    const startDayKey = zonedDayKey(block.startsAtUtc, timezone);
    const endDayKey = zonedDayKey(block.endsAtUtc, timezone);
    for (const dayKey of dayKeys) {
      if (dayKey < startDayKey || dayKey > endDayKey) continue;
      const columnKey = view === "day" ? ownerKey : dayKey;
      if (!columnKeys.has(columnKey)) continue;
      events.push({
        id: `block-${block.id}-${dayKey}`,
        columnKey,
        startMinutes: dayKey === startDayKey ? zonedMinutes(block.startsAtUtc, timezone) : 0,
        endMinutes: dayKey === endDayKey ? zonedMinutes(block.endsAtUtc, timezone) : 24 * 60,
        title: view === "week" && !singleOwner && ownerName ? `Занято · ${ownerName}` : "Занято",
        subtitle: block.reason,
        statusClass: "",
        kind: "block"
      });
    }
  };
  for (const block of timeBlocks) {
    pushBlock(block, `s:${block.specialistId}`, `${block.specialist.firstName} ${block.specialist.lastName}`);
  }
  for (const block of resourceBlocks) pushBlock(block, `r:${block.resourceId}`);

  // Grid bounds: cover 09:00–20:00 plus any earlier/later work or events.
  const starts = [
    9 * 60,
    ...columns.flatMap((column) => column.workRanges.map((range) => range.start)),
    ...events.filter((event) => event.kind === "appointment").map((event) => event.startMinutes)
  ];
  const ends = [
    20 * 60,
    ...columns.flatMap((column) => column.workRanges.map((range) => range.end)),
    ...events.filter((event) => event.kind === "appointment").map((event) => event.endMinutes)
  ];
  const dayStartMinutes = Math.max(0, Math.min(...starts));
  const dayEndMinutes = Math.min(24 * 60, Math.max(...ends));

  const step = view === "day" ? 1 : 7;
  const appointmentCount = appointments.length;
  const rangeLabel =
    view === "day" ? formatLongDay(date) : formatWeekRange(dayKeys[0], dayKeys[dayKeys.length - 1]);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={CalendarDays}
        title="Календарь"
        description={
          <span className="first-letter:uppercase">
            {rangeLabel} · записей: {appointmentCount}
            {specialistScoped ? " · только ваши" : ""}
          </span>
        }
      />
      <CalendarToolbar
        view={view}
        date={date}
        todayKey={todayKey}
        prevDate={addDaysKey(date, -step)}
        nextDate={addDaysKey(date, step)}
        owner={ownerValue}
        specialists={
          specialistScoped
            ? undefined
            : allSpecialists.map((item) => ({ value: `s:${item.id}`, label: `${item.firstName} ${item.lastName}` }))
        }
        resources={allResources.map((item) => ({ value: `r:${item.id}`, label: item.name }))}
      />
      {columns.length === 0 ? (
        <EmptyState
          icon={CalendarOff}
          title="Нет специалистов и аппаратов"
          description="Добавьте специалиста в разделе «Специалисты», чтобы вести запись."
        />
      ) : (
        <CalendarGrid
          columns={columns}
          events={events}
          dayStartMinutes={dayStartMinutes}
          dayEndMinutes={dayEndMinutes}
          todayKey={todayKey}
          nowMinutes={zonedMinutes(new Date(), timezone)}
          minColumnWidth={view === "day" ? 190 : 120}
        />
      )}
    </div>
  );
}

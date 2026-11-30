"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useAppointmentUi } from "@/components/admin/appointment-ui";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/week";

export type CalendarColumn = {
  key: string;
  heading: string;
  /** Second line under the heading, e.g. "Выходной" or the specialist's role. */
  note?: string;
  isToday: boolean;
  /** Calendar date (YYYY-MM-DD) this column shows — used when creating a booking. */
  dateKey: string;
  /** Owner of the column; passed to the new-appointment form as a prefill. */
  specialistId?: string;
  resourceId?: string;
  /** Work intervals (minutes since midnight). Empty for a day off. */
  workRanges: { start: number; end: number }[];
  /** False when the column mixes several owners and work hours aren't known. */
  showsWorkHours: boolean;
};

export type CalendarEvent = {
  id: string;
  /** Present for appointments: opens the appointment card on click. */
  appointmentId?: string;
  columnKey: string;
  startMinutes: number;
  endMinutes: number;
  title: string;
  subtitle?: string | null;
  statusClass: string;
  kind: "appointment" | "block";
};

type CalendarGridProps = {
  columns: CalendarColumn[];
  events: CalendarEvent[];
  dayStartMinutes: number;
  dayEndMinutes: number;
  /** Clinic "today" and current time, to block booking in the past and draw the now-line. */
  todayKey: string;
  nowMinutes: number;
  /** Minimum column width in px; the grid scrolls sideways when columns don't fit. */
  minColumnWidth?: number;
};

const HOUR_HEIGHT = 64; // px per hour
const MIN_EVENT_HEIGHT = 24;
const CLICK_STEP = 30; // minutes

type PositionedEvent = CalendarEvent & { colIndex: number; colCount: number };

/**
 * Assign overlapping events to side-by-side columns so they don't cover each
 * other. Events that transitively overlap form a cluster sharing a column count.
 */
function layoutEvents(events: CalendarEvent[]): PositionedEvent[] {
  const sorted = [...events].sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);
  const result: PositionedEvent[] = [];
  let cluster: PositionedEvent[] = [];
  let clusterEnd = -Infinity;

  const flush = () => {
    const colCount = cluster.reduce((max, event) => Math.max(max, event.colIndex + 1), 0);
    for (const event of cluster) event.colCount = colCount;
    result.push(...cluster);
    cluster = [];
    clusterEnd = -Infinity;
  };

  for (const event of sorted) {
    if (event.startMinutes >= clusterEnd && cluster.length > 0) flush();
    let colIndex = 0;
    while (cluster.some((item) => item.colIndex === colIndex && item.endMinutes > event.startMinutes)) {
      colIndex += 1;
    }
    cluster.push({ ...event, colIndex, colCount: 1 });
    clusterEnd = Math.max(clusterEnd, event.endMinutes);
  }
  if (cluster.length > 0) flush();
  return result;
}

export function CalendarGrid({
  columns,
  events,
  dayStartMinutes,
  dayEndMinutes,
  todayKey,
  nowMinutes,
  minColumnWidth = 120
}: CalendarGridProps) {
  const { canWrite, openNew, openAppointment } = useAppointmentUi();
  const [hover, setHover] = useState<{ columnKey: string; minutes: number } | null>(null);

  const startHour = Math.floor(dayStartMinutes / 60);
  const endHour = Math.ceil(dayEndMinutes / 60);
  const gridHeight = (endHour - startHour) * HOUR_HEIGHT;
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  const offsetTop = (minutes: number) => ((minutes - startHour * 60) / 60) * HOUR_HEIGHT;
  const template = `56px repeat(${columns.length}, minmax(${minColumnWidth}px, 1fr))`;

  /** Minutes (snapped to the click step) under the pointer, or null when the cell is in the past. */
  function minutesAt(event: React.MouseEvent<HTMLDivElement>, column: CalendarColumn) {
    const rect = event.currentTarget.getBoundingClientRect();
    const raw = startHour * 60 + ((event.clientY - rect.top) / HOUR_HEIGHT) * 60;
    const minutes = Math.floor(raw / CLICK_STEP) * CLICK_STEP;
    if (column.dateKey < todayKey) return null;
    if (column.dateKey === todayKey && minutes + CLICK_STEP <= nowMinutes) return null;
    return minutes;
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
      <div style={{ minWidth: 56 + columns.length * minColumnWidth }}>
        <div className="sticky top-0 z-20 grid border-b bg-card" style={{ gridTemplateColumns: template }}>
          <div className="border-r" />
          {columns.map((column) => (
            <div
              key={column.key}
              className={cn(
                "border-r px-2 py-2 text-center last:border-r-0",
                column.isToday && "bg-primary/10"
              )}
            >
              <p className="truncate text-sm font-medium first-letter:uppercase">{column.heading}</p>
              {column.note && <p className="truncate text-xs text-muted-foreground">{column.note}</p>}
            </div>
          ))}
        </div>

        <div className="grid" style={{ gridTemplateColumns: template }}>
          <div className="relative border-r" style={{ height: gridHeight }}>
            {hours.map((hour, index) => (
              <div
                key={hour}
                className={cn(
                  "absolute inset-x-0 pr-2 text-right text-[11px] tabular-nums text-muted-foreground",
                  index > 0 && "-translate-y-1/2"
                )}
                style={{ top: index * HOUR_HEIGHT }}
              >
                {String(hour).padStart(2, "0")}:00
              </div>
            ))}
          </div>

          {columns.map((column) => {
            const columnEvents = layoutEvents(events.filter((event) => event.columnKey === column.key));
            const dayOff = column.showsWorkHours && column.workRanges.length === 0;
            const hovered = hover?.columnKey === column.key ? hover.minutes : null;
            return (
              <div
                key={column.key}
                className={cn(
                  "relative border-r last:border-r-0",
                  column.showsWorkHours && "bg-muted/50",
                  canWrite && "cursor-pointer"
                )}
                style={{ height: gridHeight }}
                onMouseMove={(event) => {
                  if (!canWrite || event.target !== event.currentTarget) return setHover(null);
                  const minutes = minutesAt(event, column);
                  setHover(minutes === null ? null : { columnKey: column.key, minutes });
                }}
                onMouseLeave={() => setHover(null)}
                onClick={(event) => {
                  if (!canWrite || event.target !== event.currentTarget) return;
                  const minutes = minutesAt(event, column);
                  if (minutes === null) return;
                  openNew({
                    date: column.dateKey,
                    time: formatMinutes(minutes),
                    specialistId: column.specialistId,
                    resourceId: column.resourceId
                  });
                }}
              >
                {/* Рабочее время — светлое; нерабочее остаётся приглушённым. */}
                {column.workRanges.map((range, index) => (
                  <div
                    key={`work-${index}`}
                    className="pointer-events-none absolute inset-x-0 bg-card"
                    style={{
                      top: Math.max(0, offsetTop(range.start)),
                      height: Math.max(0, ((range.end - range.start) / 60) * HOUR_HEIGHT)
                    }}
                  />
                ))}

                {hours.map((hour, index) => (
                  <div
                    key={`line-${hour}`}
                    className="pointer-events-none absolute inset-x-0 border-t border-border/70"
                    style={{ top: index * HOUR_HEIGHT }}
                  />
                ))}
                {hours.map((hour, index) => (
                  <div
                    key={`half-${hour}`}
                    className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border/40"
                    style={{ top: index * HOUR_HEIGHT + HOUR_HEIGHT / 2 }}
                  />
                ))}

                {dayOff && (
                  <p className="pointer-events-none absolute inset-x-0 top-6 text-center text-xs text-muted-foreground">
                    Не работает
                  </p>
                )}

                {hovered !== null && (
                  <div
                    className="pointer-events-none absolute inset-x-1 flex items-center gap-1 rounded-md border border-dashed border-primary bg-primary/10 px-1.5 text-[11px] font-medium text-primary"
                    style={{ top: offsetTop(hovered), height: (CLICK_STEP / 60) * HOUR_HEIGHT }}
                  >
                    <Plus className="h-3 w-3" />
                    {formatMinutes(hovered)}
                  </div>
                )}

                {column.isToday && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60 && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-rose-500"
                    style={{ top: offsetTop(nowMinutes) }}
                  />
                )}

                {columnEvents.map((event) => {
                  const top = Math.max(0, offsetTop(event.startMinutes));
                  const bottom = Math.min(gridHeight, offsetTop(event.endMinutes));
                  const height = Math.max(MIN_EVENT_HEIGHT, bottom - top);
                  const widthPct = 100 / event.colCount;
                  const style = {
                    top,
                    height,
                    left: `calc(${event.colIndex * widthPct}% + 2px)`,
                    width: `calc(${widthPct}% - 4px)`
                  };
                  const time = `${formatMinutes(event.startMinutes)}–${formatMinutes(event.endMinutes)}`;
                  if (event.kind === "block") {
                    return (
                      <div
                        key={event.id}
                        style={style}
                        title={`${time} · ${event.title}${event.subtitle ? ` · ${event.subtitle}` : ""}`}
                        className="absolute cursor-default overflow-hidden rounded-md border border-dashed border-muted-foreground/40 bg-muted px-1.5 py-1 text-[11px] leading-tight text-muted-foreground"
                      >
                        <span className="block font-medium">{event.title}</span>
                        {height > 34 && event.subtitle && <span className="block truncate">{event.subtitle}</span>}
                      </div>
                    );
                  }
                  return (
                    <button
                      key={event.id}
                      type="button"
                      style={style}
                      title={`${time} · ${event.title}${event.subtitle ? ` · ${event.subtitle}` : ""}`}
                      onClick={() => event.appointmentId && openAppointment(event.appointmentId)}
                      className={cn(
                        "absolute overflow-hidden rounded-md border px-1.5 py-1 text-left text-xs leading-tight shadow-sm transition hover:z-10 hover:shadow-md",
                        event.statusClass
                      )}
                    >
                      <span className="block truncate font-semibold">
                        <span className="tabular-nums">{formatMinutes(event.startMinutes)}</span> {event.title}
                      </span>
                      {height > 36 && event.subtitle && (
                        <span className="block truncate opacity-80">{event.subtitle}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { addDaysKey, clinicTodayKey, formatDayHeading } from "@/lib/week";

type Slot = { startsAtUtc: string; available: boolean; label: string };

type SlotPickerProps = {
  serviceId: string;
  /** Not needed for services tied to a shared resource (laser). */
  specialistId?: string;
  excludeAppointmentId?: string;
  timezone: string;
  date: string;
  onDateChange: (date: string) => void;
  value: string | null;
  onChange: (startsAtUtc: string | null) => void;
  /** HH:MM hint (e.g. the calendar cell that was clicked) to preselect the nearest free slot. */
  preferredTime?: string;
};

function labelMinutes(label: string) {
  const [hour, minute] = label.split(":").map(Number);
  return (hour || 0) * 60 + (minute || 0);
}

/** Выбор дня и свободного окна. Источник окон тот же, что проверяет сервер при записи. */
export function SlotPicker({
  serviceId,
  specialistId,
  excludeAppointmentId,
  timezone,
  date,
  onDateChange,
  value,
  onChange,
  preferredTime
}: SlotPickerProps) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = clinicTodayKey(timezone);

  useEffect(() => {
    const controller = new AbortController();
    setSlots(null);
    setError(null);
    const params = new URLSearchParams({ serviceId, date });
    if (specialistId) params.set("specialistId", specialistId);
    if (excludeAppointmentId) params.set("excludeAppointmentId", excludeAppointmentId);
    fetch(`/api/admin/slots?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить свободное время");
        const loaded: Slot[] = data.slots;
        setSlots(loaded);
        const free = loaded.filter((slot) => slot.available);
        if (preferredTime && free.length > 0) {
          const target = labelMinutes(preferredTime);
          const nearest = free.reduce((best, slot) =>
            Math.abs(labelMinutes(slot.label) - target) < Math.abs(labelMinutes(best.label) - target)
              ? slot
              : best
          );
          onChange(nearest.startsAtUtc);
        } else {
          onChange(null);
        }
      })
      .catch((reason) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Не удалось загрузить свободное время");
      });
    return () => controller.abort();
    // onChange is intentionally left out: the parent passes a fresh closure each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceId, specialistId, excludeAppointmentId, date, preferredTime]);

  const quickDays = [0, 1, 2].map((offset) => addDaysKey(today, offset));
  const quickLabels = ["Сегодня", "Завтра", "Послезавтра"];
  const freeCount = slots?.filter((slot) => slot.available).length ?? 0;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label="Предыдущий день"
          disabled={date <= today}
          onClick={() => onDateChange(addDaysKey(date, -1))}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <Input
          type="date"
          lang="ru"
          aria-label="Дата записи"
          value={date}
          min={today}
          onChange={(event) => event.target.value && onDateChange(event.target.value)}
          className="h-10 w-40"
        />
        <button
          type="button"
          aria-label="Следующий день"
          onClick={() => onDateChange(addDaysKey(date, 1))}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border hover:bg-muted"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <span className="text-sm capitalize text-muted-foreground">{formatDayHeading(date)}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {quickDays.map((day, index) => (
          <button
            key={day}
            type="button"
            onClick={() => onDateChange(day)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition",
              day === date ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted"
            )}
          >
            {quickLabels[index]}
          </button>
        ))}
      </div>

      {error && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm">{error}</p>}
      {!error && slots === null && <p className="text-sm text-muted-foreground">Загружаем свободное время…</p>}
      {!error && slots !== null && slots.length === 0 && (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          В этот день приёма нет — выберите другую дату.
        </p>
      )}
      {!error && slots !== null && slots.length > 0 && (
        <>
          {freeCount === 0 && (
            <p className="text-sm text-muted-foreground">На этот день всё занято — выберите другую дату.</p>
          )}
          <div className="grid grid-cols-5 gap-1.5" role="listbox" aria-label="Свободное время">
            {slots.map((slot) => (
              <button
                key={slot.startsAtUtc}
                type="button"
                role="option"
                aria-selected={value === slot.startsAtUtc}
                disabled={!slot.available}
                onClick={() => onChange(slot.startsAtUtc)}
                className={cn(
                  "h-9 rounded-md border text-sm tabular-nums transition",
                  value === slot.startsAtUtc
                    ? "border-primary bg-primary text-primary-foreground"
                    : slot.available
                      ? "bg-card hover:border-primary hover:bg-primary/10"
                      : "cursor-not-allowed border-dashed bg-muted/50 text-muted-foreground/60 line-through"
                )}
              >
                {slot.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

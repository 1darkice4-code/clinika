"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { useCrmUi } from "@/components/admin/crm-ui";
import { Field } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { localDateTimeToUtc } from "@/lib/date-time";
import { cn } from "@/lib/utils";
import { addDaysKey, clinicTodayKey } from "@/lib/week";

export type WeekdaySchedule = {
  weekday: number;
  startsAtLocalTime: string;
  endsAtLocalTime: string;
  breakStart: string;
  breakEnd: string;
};

export type TimeBlockView = { id: string; label: string; reason: string };

type DayState = { enabled: boolean; start: string; end: string; breakStart: string; breakEnd: string };

const weekdays = [
  { value: 1, label: "Понедельник" },
  { value: 2, label: "Вторник" },
  { value: 3, label: "Среда" },
  { value: 4, label: "Четверг" },
  { value: 5, label: "Пятница" },
  { value: 6, label: "Суббота" },
  { value: 7, label: "Воскресенье" }
];

const reasonIdeas = ["Отпуск", "Больничный", "Обучение", "Личные дела", "Обслуживание аппарата"];

type ScheduleEditorProps = {
  owner: { kind: "specialist" | "resource"; id: string; name: string };
  timezone: string;
  schedule: WeekdaySchedule[];
  blocks: TimeBlockView[];
  canWrite: boolean;
};

export function ScheduleEditor({ owner, timezone, schedule, blocks, canWrite }: ScheduleEditorProps) {
  const router = useRouter();
  const { notify } = useCrmUi();
  const ownerKey = owner.kind === "resource" ? "resourceId" : "specialistId";
  const [days, setDays] = useState<Record<number, DayState>>(() =>
    Object.fromEntries(
      weekdays.map(({ value }) => {
        const row = schedule.find((item) => item.weekday === value);
        return [
          value,
          {
            enabled: Boolean(row),
            start: row?.startsAtLocalTime ?? "09:00",
            end: row?.endsAtLocalTime ?? "18:00",
            breakStart: row?.breakStart ?? "",
            breakEnd: row?.breakEnd ?? ""
          }
        ];
      })
    )
  );
  const [saving, setSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const today = clinicTodayKey(timezone);
  const [blockMode, setBlockMode] = useState<"hours" | "days">("days");
  const [blockError, setBlockError] = useState<string | null>(null);
  const [blockPending, setBlockPending] = useState(false);
  const [reason, setReason] = useState("");

  function update(weekday: number, patch: Partial<DayState>) {
    setDays((current) => ({ ...current, [weekday]: { ...current[weekday], ...patch } }));
  }

  function copyToWorkdays(weekday: number) {
    const source = days[weekday];
    setDays((current) =>
      Object.fromEntries(
        Object.entries(current).map(([key, value]) => [key, value.enabled ? { ...source } : value])
      )
    );
  }

  async function saveSchedule() {
    const enabled = weekdays.filter(({ value }) => days[value].enabled);
    if (enabled.length === 0) return setScheduleError("Отметьте хотя бы один рабочий день.");
    for (const { value, label } of enabled) {
      const day = days[value];
      if (!day.start || !day.end || day.start >= day.end) {
        return setScheduleError(`${label}: конец рабочего дня должен быть позже начала.`);
      }
      if (Boolean(day.breakStart) !== Boolean(day.breakEnd)) {
        return setScheduleError(`${label}: укажите и начало, и конец перерыва — или оставьте оба пустыми.`);
      }
      if (day.breakStart && (day.breakStart >= day.breakEnd || day.breakStart < day.start || day.breakEnd > day.end)) {
        return setScheduleError(`${label}: перерыв должен быть внутри рабочего дня.`);
      }
    }
    setSaving(true);
    setScheduleError(null);
    try {
      const response = await fetch("/api/admin/schedule/work-schedules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          [ownerKey]: owner.id,
          schedules: enabled.map(({ value }) => ({
            weekday: value,
            startsAtLocalTime: days[value].start,
            endsAtLocalTime: days[value].end,
            breaksJson: days[value].breakStart
              ? [{ startsAtLocalTime: days[value].breakStart, endsAtLocalTime: days[value].breakEnd }]
              : []
          }))
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить график");
      notify("График сохранён");
      router.refresh();
    } catch (error) {
      setScheduleError(error instanceof Error ? error.message : "Не удалось сохранить график");
    } finally {
      setSaving(false);
    }
  }

  async function addBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const value = (name: string) => String(form.get(name) ?? "");
    let startsAt: Date;
    let endsAt: Date;
    if (blockMode === "days") {
      const from = value("dateFrom");
      const to = value("dateTo") || from;
      if (to < from) return setBlockError("Дата окончания раньше даты начала.");
      startsAt = localDateTimeToUtc(from, "00:00", timezone);
      endsAt = localDateTimeToUtc(addDaysKey(to, 1), "00:00", timezone);
    } else {
      const date = value("date");
      if (value("from") >= value("to")) return setBlockError("Конец должен быть позже начала.");
      startsAt = localDateTimeToUtc(date, value("from"), timezone);
      endsAt = localDateTimeToUtc(date, value("to"), timezone);
    }
    setBlockPending(true);
    setBlockError(null);
    try {
      const response = await fetch("/api/admin/schedule/time-blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          [ownerKey]: owner.id,
          startsAtUtc: startsAt.toISOString(),
          endsAtUtc: endsAt.toISOString(),
          reason: reason.trim()
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось закрыть время");
      notify(
        data.overlapping > 0
          ? `Время закрыто. В нём остались записи (${data.overlapping}) — перенесите их`
          : "Время закрыто для записи"
      );
      formElement.reset();
      setReason("");
      router.refresh();
    } catch (error) {
      setBlockError(error instanceof Error ? error.message : "Не удалось закрыть время");
    } finally {
      setBlockPending(false);
    }
  }

  async function removeBlock(id: string) {
    const response = await fetch(`/api/admin/schedule/time-blocks/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return notify(data.error ?? "Не удалось открыть время");
    }
    notify("Время снова открыто для записи");
    router.refresh();
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Рабочие часы</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Повторяются каждую неделю. По ним считаются свободные окна для записи.
            </p>
          </div>
        </CardHeader>
        <CardContent className="py-2">
          <div className="divide-y">
            {weekdays.map(({ value, label }) => {
              const day = days[value];
              return (
                <div key={value} className="flex items-start gap-4 py-2.5">
                  <label className="flex h-9 w-36 shrink-0 items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={day.enabled}
                      disabled={!canWrite}
                      onChange={(event) => update(value, { enabled: event.target.checked })}
                    />
                    {label}
                  </label>
                  {day.enabled ? (
                    <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                      <span className="flex items-center gap-1.5 text-sm">
                        <Input
                          type="time"
                          lang="ru"
                          aria-label={`${label}: начало`}
                          value={day.start}
                          disabled={!canWrite}
                          onChange={(event) => update(value, { start: event.target.value })}
                          className="h-9 w-32"
                        />
                        —
                        <Input
                          type="time"
                          lang="ru"
                          aria-label={`${label}: конец`}
                          value={day.end}
                          disabled={!canWrite}
                          onChange={(event) => update(value, { end: event.target.value })}
                          className="h-9 w-32"
                        />
                      </span>
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        перерыв
                        <Input
                          type="time"
                          lang="ru"
                          aria-label={`${label}: начало перерыва`}
                          value={day.breakStart}
                          disabled={!canWrite}
                          onChange={(event) => update(value, { breakStart: event.target.value })}
                          className="h-9 w-32"
                        />
                        —
                        <Input
                          type="time"
                          lang="ru"
                          aria-label={`${label}: конец перерыва`}
                          value={day.breakEnd}
                          disabled={!canWrite}
                          onChange={(event) => update(value, { breakEnd: event.target.value })}
                          className="h-9 w-32"
                        />
                      </span>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => copyToWorkdays(value)}
                          title="Скопировать эти часы на все рабочие дни"
                          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          На все дни
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="flex h-9 items-center text-sm text-muted-foreground">Выходной</span>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-3 border-t px-5 py-3">
            <Button type="button" onClick={saveSchedule} disabled={saving}>
              {saving ? "Сохраняем…" : "Сохранить график"}
            </Button>
            {scheduleError && <p className="text-sm text-destructive">{scheduleError}</p>}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Закрытое время</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">Отпуск, больничный или занятые часы — запись на них закрыта.</p>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          {blocks.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ближайшее время ничем не закрыто.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {blocks.map((block) => (
                <li key={block.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{block.label}</span>
                    <span className="block text-xs text-muted-foreground">{block.reason}</span>
                  </span>
                  {canWrite && (
                    <button
                      type="button"
                      aria-label="Открыть это время для записи"
                      title="Открыть это время для записи"
                      onClick={() => removeBlock(block.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {canWrite && (
            <form className="grid gap-3 rounded-md border p-3" onSubmit={addBlock}>
              <div className="inline-flex w-fit rounded-md border bg-card p-0.5 text-sm">
                {(
                  [
                    ["days", "Целые дни"],
                    ["hours", "Часть дня"]
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBlockMode(mode)}
                    className={cn(
                      "rounded px-3 py-1 font-medium",
                      blockMode === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {blockMode === "days" ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="С">
                    <Input name="dateFrom" type="date" lang="ru" required min={today} defaultValue={today} />
                  </Field>
                  <Field label="По (включительно)">
                    <Input name="dateTo" type="date" lang="ru" min={today} />
                  </Field>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Дата">
                    <Input name="date" type="date" lang="ru" required min={today} defaultValue={today} />
                  </Field>
                  <Field label="С">
                    <Input name="from" type="time" lang="ru" required defaultValue="13:00" />
                  </Field>
                  <Field label="До">
                    <Input name="to" type="time" lang="ru" required defaultValue="14:00" />
                  </Field>
                </div>
              )}
              <Field label="Причина">
                <Input value={reason} onChange={(event) => setReason(event.target.value)} required minLength={2} maxLength={300} />
              </Field>
              <div className="-mt-1 flex flex-wrap gap-1.5">
                {reasonIdeas
                  .filter((idea) => owner.kind === "resource" || idea !== "Обслуживание аппарата")
                  .map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setReason(idea)}
                      className="rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {idea}
                    </button>
                  ))}
              </div>
              {blockError && <p className="text-sm text-destructive">{blockError}</p>}
              <Button type="submit" variant="secondary" disabled={blockPending} className="w-fit">
                Закрыть время для записи
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

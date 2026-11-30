"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useAppointmentUi } from "@/components/admin/appointment-ui";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type OwnerOption = { value: string; label: string };

type CalendarToolbarProps = {
  view: "day" | "week";
  date: string;
  todayKey: string;
  prevDate: string;
  nextDate: string;
  owner?: string;
  /** Owner filter is offered to managers in the week view only. */
  specialists?: OwnerOption[];
  resources?: OwnerOption[];
};

function href(view: string, date: string, owner?: string) {
  const params = new URLSearchParams({ view, date });
  if (owner) params.set("owner", owner);
  return `/admin/calendar?${params.toString()}`;
}

const navButton = "inline-flex h-10 items-center justify-center rounded-md border bg-card text-sm font-medium hover:bg-muted";

export function CalendarToolbar({
  view,
  date,
  todayKey,
  prevDate,
  nextDate,
  owner,
  specialists,
  resources
}: CalendarToolbarProps) {
  const router = useRouter();
  const { canWrite, openNew } = useAppointmentUi();
  const showOwner = view === "week" && specialists !== undefined;
  const ownerSpecialistId = owner?.startsWith("s:") ? owner.slice(2) : undefined;
  const ownerResourceId = owner?.startsWith("r:") ? owner.slice(2) : undefined;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-md border bg-card p-0.5">
        {(["day", "week"] as const).map((item) => (
          <Link
            key={item}
            href={href(item, date, item === "week" ? owner : undefined)}
            aria-current={view === item ? "page" : undefined}
            className={cn(
              "rounded px-3 py-1.5 text-sm font-medium transition",
              view === item ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {item === "day" ? "День" : "Неделя"}
          </Link>
        ))}
      </div>

      <div className="flex items-center gap-1">
        <Link
          href={href(view, prevDate, owner)}
          aria-label={view === "day" ? "Предыдущий день" : "Предыдущая неделя"}
          className={cn(navButton, "w-10")}
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <Link href={href(view, todayKey, owner)} className={cn(navButton, "px-3")}>
          Сегодня
        </Link>
        <Link
          href={href(view, nextDate, owner)}
          aria-label={view === "day" ? "Следующий день" : "Следующая неделя"}
          className={cn(navButton, "w-10")}
        >
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      <Input
        type="date"
        lang="ru"
        aria-label="Перейти к дате"
        value={date}
        onChange={(event) => event.target.value && router.push(href(view, event.target.value, owner))}
        className="h-10 w-40"
      />

      {showOwner && (
        <Select
          aria-label="Специалист или аппарат"
          value={owner ?? ""}
          onChange={(event) => router.push(href(view, date, event.target.value || undefined))}
          className="h-10 w-56"
        >
          <option value="">Все специалисты и аппараты</option>
          <optgroup label="Специалисты">
            {specialists?.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </optgroup>
          {resources && resources.length > 0 && (
            <optgroup label="Аппараты">
              {resources.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
      )}

      {canWrite && (
        <Button
          type="button"
          className="h-10"
          onClick={() =>
            openNew({
              date: date < todayKey ? todayKey : date,
              specialistId: ownerSpecialistId,
              resourceId: ownerResourceId
            })
          }
        >
          <Plus className="h-4 w-4" />
          Новая запись
        </Button>
      )}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCrmUi } from "@/components/admin/crm-ui";
import { Badge } from "@/components/ui/badge";
import { appointmentStatusClasses, appointmentStatusLabels } from "@/domain/crm/status-labels";
import { cn } from "@/lib/utils";

type AppointmentStatus = keyof typeof appointmentStatusLabels;

/** Следующий шаг по записи прямо из списка дня. */
const quickAction: Partial<Record<AppointmentStatus, { status: AppointmentStatus; label: string }>> = {
  PENDING_CONFIRMATION: { status: "CONFIRMED", label: "Подтвердить" },
  CONFIRMED: { status: "ARRIVED", label: "Пришёл" },
  ARRIVED: { status: "COMPLETED", label: "Оказана" }
};

export type ScheduleRowData = {
  id: string;
  time: string;
  clientName: string;
  phone: string;
  service: string;
  performer: string;
  status: AppointmentStatus;
  comment: string | null;
  past: boolean;
};

export function ScheduleRow({ row }: { row: ScheduleRowData }) {
  const router = useRouter();
  const { canWrite, openAppointment, notify } = useCrmUi();
  const [pending, setPending] = useState(false);
  const action = canWrite ? quickAction[row.status] : undefined;

  async function run() {
    if (!action) return;
    setPending(true);
    try {
      const response = await fetch(`/api/admin/appointments/${row.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: action.status })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось обновить запись");
      notify(`${row.clientName}: ${appointmentStatusLabels[action.status].toLowerCase()}`);
      router.refresh();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Не удалось обновить запись");
    } finally {
      setPending(false);
    }
  }

  const finished = ["COMPLETED", "NO_SHOW", "CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"].includes(row.status);

  return (
    <div className={cn("flex items-center gap-4 py-3", finished && "opacity-60")}>
      <button
        type="button"
        onClick={() => openAppointment(row.id)}
        className="grid min-w-0 flex-1 grid-cols-[64px_minmax(0,1fr)] items-start gap-3 text-left"
      >
        <span className={cn("text-base font-semibold tabular-nums", row.past && !finished && "text-muted-foreground")}>
          {row.time}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium hover:underline">{row.clientName}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {row.service} · {row.performer}
          </span>
          {row.comment && <span className="mt-0.5 block truncate text-xs text-muted-foreground">«{row.comment}»</span>}
        </span>
      </button>
      <Badge className={cn("hidden md:inline-flex", appointmentStatusClasses[row.status])}>
        {appointmentStatusLabels[row.status]}
      </Badge>
      {action ? (
        <button
          type="button"
          disabled={pending}
          onClick={run}
          className="h-9 w-28 shrink-0 rounded-md border bg-card text-sm font-medium transition hover:border-primary hover:bg-primary/10 disabled:opacity-50"
        >
          {action.label}
        </button>
      ) : (
        canWrite && <span className="w-28 shrink-0" />
      )}
    </div>
  );
}

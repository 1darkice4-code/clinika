"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Pencil } from "lucide-react";
import { useCrmUi } from "@/components/admin/crm-ui";
import type { TaskView } from "@/domain/task/task-view";
import { cn } from "@/lib/utils";

type TaskItemProps = {
  task: TaskView;
  /** Hide the client link when the task is shown on that client's card. */
  showClient?: boolean;
  showAssignee?: boolean;
  /** The viewer may tick this task (manager or its assignee). */
  canComplete: boolean;
};

/** Строка задачи: галочка «сделано», срок, ответственный и ссылки на клиента, заявку, запись. */
export function TaskItem({ task, showClient = true, showAssignee = true, canComplete }: TaskItemProps) {
  const router = useRouter();
  const { canManageTasks, openTask, openAppointment, notify } = useCrmUi();
  const [done, setDone] = useState(task.status === "DONE");
  const [pending, setPending] = useState(false);

  async function toggle() {
    const next = !done;
    setDone(next);
    setPending(true);
    try {
      const response = await fetch(`/api/admin/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next ? "DONE" : "OPEN" })
      });
      if (!response.ok) throw new Error();
      notify(next ? "Задача выполнена" : "Задача снова открыта");
      router.refresh();
    } catch {
      setDone(!next);
      notify("Не удалось обновить задачу");
    } finally {
      setPending(false);
    }
  }

  const cancelled = task.status === "CANCELLED";

  return (
    <div className="group flex items-start gap-3 py-2.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? "Вернуть задачу в работу" : "Отметить выполненной"}
        disabled={!canComplete || pending || cancelled}
        onClick={toggle}
        className={cn(
          "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition",
          done ? "border-emerald-600 bg-emerald-600 text-white" : "border-muted-foreground/40 hover:border-primary",
          (!canComplete || cancelled) && "cursor-default opacity-50"
        )}
      >
        {done && <Check className="h-3 w-3" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", (done || cancelled) && "text-muted-foreground line-through")}>
          {task.title}
        </p>
        {task.description && (
          <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-xs text-muted-foreground">{task.description}</p>
        )}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          {task.dueLabel && (
            <span
              className={cn(
                "font-medium",
                !done && task.overdue && "text-rose-600",
                !done && !task.overdue && task.dueToday && "text-amber-600"
              )}
            >
              {!done && task.overdue ? "просрочена · " : ""}
              {task.dueLabel}
            </span>
          )}
          {showAssignee && <span>{task.assignee?.name ?? "Не назначен"}</span>}
          {showClient && task.client && (
            <Link href={`/admin/clients/${task.client.id}`} className="text-primary hover:underline">
              {task.client.name}
            </Link>
          )}
          {task.lead && (
            <Link
              href={`/admin/leads?group=all&q=${encodeURIComponent(task.lead.publicNumber)}`}
              className="text-primary hover:underline"
            >
              заявка {task.lead.publicNumber}
            </Link>
          )}
          {task.appointment && (
            <button
              type="button"
              onClick={() => openAppointment(task.appointment!.id)}
              className="text-left text-primary hover:underline"
            >
              {task.appointment.label}
            </button>
          )}
        </p>
      </div>
      {canManageTasks && task.status === "OPEN" && (
        <button
          type="button"
          aria-label="Изменить задачу"
          onClick={() => openTask({ edit: task })}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus:opacity-100 group-hover:opacity-100"
        >
          <Pencil className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

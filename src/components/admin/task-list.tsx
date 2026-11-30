import Link from "next/link";
import { Check, X } from "lucide-react";
import { ActionButton } from "@/components/admin/action-button";
import { Badge } from "@/components/ui/badge";
import { taskStatusClasses, taskStatusLabels } from "@/domain/crm/status-labels";
import { formatClinicDateTime } from "@/lib/date-time";
import { cn } from "@/lib/utils";

export type TaskItem = {
  id: string;
  title: string;
  description: string | null;
  dueAt: Date | null;
  status: "OPEN" | "DONE" | "CANCELLED";
  assignedUserId: string | null;
  assignedUser: { name: string } | null;
  client: { id: string; firstName: string; lastName: string | null; phone: string } | null;
  appointment?: { id: string; publicNumber: string } | null;
};

export function TaskList({
  tasks,
  timezone,
  canEdit,
  now = new Date()
}: {
  tasks: TaskItem[];
  timezone: string;
  canEdit: (task: TaskItem) => boolean;
  now?: Date;
}) {
  if (tasks.length === 0) return <p className="text-sm text-muted-foreground">Задач нет.</p>;
  return (
    <ul className="grid gap-2">
      {tasks.map((task) => {
        const overdue = task.status === "OPEN" && task.dueAt !== null && task.dueAt < now;
        return (
          <li
            key={task.id}
            className={cn(
              "flex flex-wrap items-start justify-between gap-3 rounded-md border p-3 text-sm",
              overdue && "border-destructive/40"
            )}
          >
            <div className="min-w-0">
              <p className="font-medium">{task.title}</p>
              <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                <span className={overdue ? "font-medium text-destructive" : undefined}>
                  {task.dueAt ? formatClinicDateTime(task.dueAt, timezone) : "Без срока"}
                  {overdue ? " · просрочена" : ""}
                </span>
                <span>· {task.assignedUser?.name ?? "любой сотрудник"}</span>
                {task.client && (
                  <span>
                    ·{" "}
                    <Link
                      href={`/admin/clients/${task.client.id}`}
                      className="text-primary hover:underline"
                    >
                      {task.client.firstName} {task.client.lastName ?? ""}
                    </Link>{" "}
                    <a href={`tel:${task.client.phone}`} className="hover:underline">
                      {task.client.phone}
                    </a>
                  </span>
                )}
                {task.appointment && (
                  <span>
                    ·{" "}
                    <Link
                      href={`/admin/appointments/${task.appointment.id}`}
                      className="hover:underline"
                    >
                      {task.appointment.publicNumber}
                    </Link>
                  </span>
                )}
              </p>
              {task.description && <p className="mt-1 text-muted-foreground">{task.description}</p>}
            </div>
            <div className="flex items-center gap-2">
              {task.status !== "OPEN" && (
                <Badge className={taskStatusClasses[task.status]}>
                  {taskStatusLabels[task.status]}
                </Badge>
              )}
              {task.status === "OPEN" && canEdit(task) && (
                <>
                  <ActionButton
                    url={`/api/admin/tasks/${task.id}`}
                    method="PATCH"
                    body={{ status: "DONE" }}
                  >
                    <Check className="h-4 w-4" />
                    Готово
                  </ActionButton>
                  <ActionButton
                    url={`/api/admin/tasks/${task.id}`}
                    method="PATCH"
                    body={{ status: "CANCELLED" }}
                    variant="ghost"
                  >
                    <X className="h-4 w-4" />
                  </ActionButton>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

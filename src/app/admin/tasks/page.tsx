import Link from "next/link";
import { ListTodo } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { PageHeader } from "@/components/admin/page-header";
import { TaskForm } from "@/components/admin/task-form";
import { TaskList, type TaskItem } from "@/components/admin/task-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone, loadStaffUsers } from "@/domain/booking/admin-booking-options";
import { dayRange } from "@/domain/finance/period";
import { canManageAllTasks } from "@/domain/task/task.service";
import { formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";

const views = [
  { key: "open", label: "Открытые" },
  { key: "mine", label: "Мои" },
  { key: "done", label: "Выполненные" }
] as const;

export default async function TasksPage({
  searchParams
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.tasksRead);
  const canWrite = hasPermission(user, permissions.tasksWrite);
  const manageAll = canManageAllTasks(user!);
  const view = (await searchParams).view ?? "open";
  const timezone = await clinicTimezone();
  const now = new Date();
  const today = formatDateInTimezone(now, timezone);
  const endOfToday = dayRange(today, timezone).endUtc;

  const scope: Prisma.TaskWhereInput = manageAll
    ? view === "mine"
      ? { OR: [{ assignedUserId: user!.id }, { assignedUserId: null }] }
      : {}
    : { assignedUserId: user!.id };
  const where: Prisma.TaskWhereInput = {
    ...scope,
    status: view === "done" ? { in: ["DONE", "CANCELLED"] } : "OPEN"
  };

  const [tasks, users] = await Promise.all([
    prisma.task.findMany({
      where,
      orderBy:
        view === "done"
          ? { updatedAt: "desc" }
          : [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      take: 300,
      include: {
        assignedUser: { select: { name: true } },
        client: { select: { id: true, firstName: true, lastName: true, phone: true } },
        appointment: { select: { id: true, publicNumber: true } }
      }
    }),
    loadStaffUsers()
  ]);

  const items: TaskItem[] = tasks;
  const canEdit = (task: TaskItem) => canWrite && (manageAll || task.assignedUserId === user!.id);
  const groups =
    view === "done"
      ? [{ title: "Завершённые", tasks: items }]
      : [
          { title: "Просрочено", tasks: items.filter((task) => task.dueAt && task.dueAt < now) },
          {
            title: "Сегодня",
            tasks: items.filter(
              (task) => task.dueAt && task.dueAt >= now && task.dueAt < endOfToday
            )
          },
          { title: "Позже", tasks: items.filter((task) => task.dueAt && task.dueAt >= endOfToday) },
          { title: "Без срока", tasks: items.filter((task) => !task.dueAt) }
        ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ListTodo}
        title="Задачи"
        description="Звонки, подтверждения и всё, что нельзя забыть."
      />
      <div className="flex flex-wrap gap-2">
        {views.map((item) => (
          <Link
            key={item.key}
            href={`/admin/tasks?view=${item.key}`}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm font-medium",
              view === item.key
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card hover:bg-muted"
            )}
          >
            {item.label}
          </Link>
        ))}
      </div>
      {canWrite && (
        <Card>
          <CardHeader>
            <CardTitle>Новая задача</CardTitle>
          </CardHeader>
          <CardContent>
            <TaskForm users={users} today={today} canAssign={manageAll} />
          </CardContent>
        </Card>
      )}
      {groups
        .filter((group) => group.tasks.length > 0 || group.title === "Сегодня")
        .map((group) => (
          <section key={group.title} className="space-y-2">
            <h2 className="text-lg font-semibold">
              {group.title} <span className="text-muted-foreground">{group.tasks.length}</span>
            </h2>
            <TaskList tasks={group.tasks} timezone={timezone} canEdit={canEdit} now={now} />
          </section>
        ))}
    </div>
  );
}

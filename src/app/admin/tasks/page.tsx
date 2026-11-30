import { ListChecks } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters } from "@/components/admin/list-filters";
import { NewTaskButton } from "@/components/admin/new-task-button";
import { PageHeader } from "@/components/admin/page-header";
import { TaskItem } from "@/components/admin/task-item";
import { Card } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can } from "@/domain/auth/rbac";
import { canManageTasks } from "@/domain/task/task.service";
import { toTaskView, taskViewInclude, type TaskView } from "@/domain/task/task-view";
import { prisma } from "@/lib/prisma";
import { addDaysKey, clinicTodayKey } from "@/lib/week";

const LIMIT = 200;

type View = "my" | "all" | "overdue" | "done";

function groupOpenTasks(tasks: TaskView[], todayKey: string) {
  const tomorrow = addDaysKey(todayKey, 1);
  const weekEnd = addDaysKey(todayKey, 7);
  const sections: { title: string; tasks: TaskView[] }[] = [
    { title: "Просрочено", tasks: [] },
    { title: "Сегодня", tasks: [] },
    { title: "Завтра", tasks: [] },
    { title: "На этой неделе", tasks: [] },
    { title: "Позже", tasks: [] },
    { title: "Без срока", tasks: [] }
  ];
  for (const task of tasks) {
    const index = !task.dueDate
      ? 5
      : task.overdue
        ? 0
        : task.dueDate === todayKey
          ? 1
          : task.dueDate === tomorrow
            ? 2
            : task.dueDate < weekEnd
              ? 3
              : 4;
    sections[index].tasks.push(task);
  }
  return sections.filter((section) => section.tasks.length > 0);
}

export default async function TasksPage({
  searchParams
}: {
  searchParams: Promise<{ view?: string; assignee?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, permissions.dashboardRead)) return <AccessDenied />;
  const manager = canManageTasks(user);

  const params = await searchParams;
  const views: View[] = manager ? ["my", "all", "overdue", "done"] : ["my", "overdue", "done"];
  const view: View = views.includes(params.view as View) ? (params.view as View) : "my";
  // Без права управлять задачами сотрудник видит только свои.
  const assignee = manager && view !== "my" ? params.assignee : undefined;
  const now = new Date();

  const scope: Prisma.TaskWhereInput =
    view === "my" || !manager ? { assignedUserId: user.id } : assignee ? { assignedUserId: assignee } : {};
  const where: Prisma.TaskWhereInput = {
    ...scope,
    ...(view === "done" ? { status: "DONE" } : { status: "OPEN" }),
    ...(view === "overdue" ? { dueAt: { lt: now } } : {})
  };
  const teamScope: Prisma.TaskWhereInput = manager ? {} : { assignedUserId: user.id };

  const [settings, tasks, myOpen, allOpen, overdue, users] = await Promise.all([
    prisma.clinicSettings.findFirst({ select: { timezone: true } }),
    prisma.task.findMany({
      where,
      orderBy:
        view === "done" ? [{ updatedAt: "desc" }] : [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      take: LIMIT,
      include: taskViewInclude
    }),
    prisma.task.count({ where: { assignedUserId: user.id, status: "OPEN" } }),
    manager ? prisma.task.count({ where: { status: "OPEN" } }) : Promise.resolve(0),
    prisma.task.count({ where: { ...teamScope, status: "OPEN", dueAt: { lt: now } } }),
    manager
      ? prisma.user.findMany({
          where: { status: "ACTIVE", deletedAt: null },
          orderBy: { name: "asc" },
          select: { id: true, name: true }
        })
      : Promise.resolve([])
  ]);
  const timezone = settings?.timezone ?? "Asia/Chita";
  const todayKey = clinicTodayKey(timezone);
  const taskViews = tasks.map((task) => toTaskView(task, timezone, now));
  const sections =
    view === "done" ? [{ title: "Выполненные", tasks: taskViews }] : groupOpenTasks(taskViews, todayKey);

  const tabLabels: Record<View, { label: string; count?: number }> = {
    my: { label: "Мои", count: myOpen },
    all: { label: "Все открытые", count: allOpen },
    overdue: { label: "Просроченные", count: overdue },
    done: { label: "Выполненные" }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ListChecks}
        title="Задачи"
        description="Звонки и напоминания команды. Отметьте задачу кружком, когда она сделана."
        actions={<NewTaskButton variant="primary">Новая задача</NewTaskButton>}
      />
      <ListFilters
        basePath="/admin/tasks"
        values={{ view: view === "my" ? undefined : view, assignee }}
        tabs={{
          name: "view",
          options: views.map((value) => ({ value, ...tabLabels[value] }))
        }}
        fields={
          manager && view !== "my"
            ? [
                {
                  kind: "select",
                  name: "assignee",
                  label: "Все сотрудники",
                  options: users.map((item) => ({ value: item.id, label: item.name }))
                }
              ]
            : []
        }
      />
      {sections.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title={view === "done" ? "Выполненных задач пока нет" : "Открытых задач нет"}
          description={
            manager
              ? "Поставьте задачу кнопкой «Новая задача» или из карточки клиента, заявки или записи."
              : "Здесь появятся задачи, которые вам поручат."
          }
        />
      ) : (
        <div className="grid gap-4">
          {sections.map((section) => (
            <Card key={section.title} className="px-5 py-3">
              <h2
                className={
                  section.title === "Просрочено"
                    ? "pb-1 text-sm font-semibold text-rose-600"
                    : "pb-1 text-sm font-semibold"
                }
              >
                {section.title} <span className="font-normal text-muted-foreground">· {section.tasks.length}</span>
              </h2>
              <div className="divide-y">
                {section.tasks.map((task) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    showAssignee={view !== "my"}
                    canComplete={manager || task.assignee?.id === user.id}
                  />
                ))}
              </div>
            </Card>
          ))}
          {tasks.length === LIMIT && (
            <p className="text-xs text-muted-foreground">Показаны первые {LIMIT} задач — уточните фильтр.</p>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useCrmUi } from "@/components/admin/crm-ui";
import { SidePanel } from "@/components/admin/side-panel";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import type { TaskView } from "@/domain/task/task-view";
import { cn } from "@/lib/utils";
import { addDaysKey, clinicTodayKey } from "@/lib/week";

export type TaskPrefill = {
  clientId?: string;
  leadId?: string;
  appointmentId?: string;
  /** Подпись «к чему задача», например «Ольга Смирнова · заявка L-1234». */
  context?: string;
  title?: string;
  /** Existing task to edit. */
  edit?: TaskView;
};

const titleIdeas = ["Перезвонить", "Напомнить о записи", "Узнать о самочувствии после процедуры"];

export function TaskPanel({ prefill, onClose }: { prefill: TaskPrefill; onClose: () => void }) {
  const router = useRouter();
  const { timezone, notify } = useCrmUi();
  const editing = prefill.edit;
  const today = clinicTodayKey(timezone);

  const [title, setTitle] = useState(editing?.title ?? prefill.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [dueDate, setDueDate] = useState(editing ? editing.dueDate : today);
  const [dueTime, setDueTime] = useState(editing?.dueTime ?? "");
  const [assignedUserId, setAssignedUserId] = useState(editing?.assignee?.id ?? "");
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/tasks/assignees")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data) return;
        setUsers(data.users);
        setAssignedUserId((current) => current || data.currentUserId);
      })
      .catch(() => undefined);
  }, []);

  const quickDates = [
    { label: "Сегодня", value: today },
    { label: "Завтра", value: addDaysKey(today, 1) },
    { label: "Через 3 дня", value: addDaysKey(today, 3) },
    { label: "Через неделю", value: addDaysKey(today, 7) },
    { label: "Без срока", value: "" }
  ];

  async function send(payload: Record<string, unknown>, done: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(editing ? `/api/admin/tasks/${editing.id}` : "/api/admin/tasks", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить задачу");
      notify(done);
      router.refresh();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить задачу");
      setPending(false);
    }
  }

  function save() {
    const fields = {
      title,
      description,
      dueDate,
      dueTime: dueDate ? dueTime : "",
      assignedUserId: assignedUserId || undefined
    };
    if (editing) return send(fields, "Задача сохранена");
    return send(
      {
        ...fields,
        clientId: prefill.clientId,
        leadId: prefill.leadId,
        appointmentId: prefill.appointmentId
      },
      "Задача поставлена"
    );
  }

  const context =
    prefill.context ??
    (editing
      ? [editing.client?.name, editing.lead && `заявка ${editing.lead.publicNumber}`, editing.appointment?.label]
          .filter(Boolean)
          .join(" · ") || undefined
      : undefined);

  return (
    <SidePanel
      title={editing ? "Задача" : "Новая задача"}
      subtitle={context}
      onClose={onClose}
      footer={
        <div className="grid gap-2">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" className="flex-1" disabled={pending || title.trim().length === 0} onClick={save}>
              {pending ? "Сохраняем…" : editing ? "Сохранить" : "Поставить задачу"}
            </Button>
            {editing && editing.status === "OPEN" && (
              <Button
                type="button"
                variant="secondary"
                className="text-destructive"
                disabled={pending}
                onClick={() => send({ status: "CANCELLED" }, "Задача удалена")}
              >
                Удалить
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={onClose}>
              Отмена
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-5">
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Что сделать</span>
          <Input
            autoFocus
            value={title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Например: перезвонить и предложить время"
          />
        </label>
        {!editing && (
          <div className="-mt-3 flex flex-wrap gap-1.5">
            {titleIdeas.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => setTitle(idea)}
                className="rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {idea}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-2 text-sm">
          <span className="font-medium">Срок</span>
          <div className="flex flex-wrap gap-1.5">
            {quickDates.map((option) => (
              <button
                key={option.label}
                type="button"
                onClick={() => setDueDate(option.value)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition",
                  dueDate === option.value
                    ? "border-primary bg-primary/10 text-foreground"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          {dueDate && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                lang="ru"
                aria-label="Дата"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className="h-10 w-44"
              />
              <Input
                type="time"
                lang="ru"
                aria-label="Время"
                value={dueTime}
                onChange={(event) => setDueTime(event.target.value)}
                className="h-10 w-32"
              />
              <span className="text-xs text-muted-foreground">
                {dueTime ? "" : "без времени — до конца дня"}
              </span>
            </div>
          )}
        </div>

        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Ответственный</span>
          <Select value={assignedUserId} onChange={(event) => setAssignedUserId(event.target.value)}>
            {users.length === 0 && <option value="">Загружаем…</option>}
            {users.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </label>

        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Подробности</span>
          <Textarea
            value={description}
            maxLength={2000}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Необязательно"
            className="min-h-20"
          />
        </label>
      </div>
    </SidePanel>
  );
}

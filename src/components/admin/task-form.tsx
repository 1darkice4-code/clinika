"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { ClientPicker, type PickedClient } from "@/components/admin/client-picker";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

export function TaskForm({
  users,
  today,
  fixedClient,
  appointmentId,
  canAssign
}: {
  users: { id: string; name: string }[];
  today: string;
  fixedClient?: PickedClient | null;
  appointmentId?: string;
  canAssign: boolean;
}) {
  const router = useRouter();
  const [client, setClient] = useState<PickedClient | null>(fixedClient ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setPending(true);
    setError(null);
    try {
      await apiSend("/api/admin/tasks", "POST", {
        title: text("title"),
        description: text("description"),
        dueDate: text("dueDate"),
        dueTime: text("dueTime"),
        assignedUserId: canAssign ? text("assignedUserId") || null : undefined,
        clientId: client?.id ?? null,
        appointmentId: appointmentId ?? null
      });
      formElement.reset();
      if (!fixedClient) setClient(null);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Field label="Задача *" className="md:col-span-2">
          <Input
            name="title"
            required
            maxLength={200}
            placeholder="Перезвонить, подтвердить визит…"
          />
        </Field>
        <Field label="Срок">
          <Input name="dueDate" type="date" defaultValue={today} />
        </Field>
        <Field label="Время">
          <Input name="dueTime" type="time" />
        </Field>
        {canAssign && (
          <Field label="Исполнитель">
            <Select name="assignedUserId" defaultValue="">
              <option value="">Любой сотрудник</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!fixedClient && (
          <Field label="Клиент" className="md:col-span-2 xl:col-span-3">
            <ClientPicker value={client} onChange={setClient} />
          </Field>
        )}
      </div>
      <Field label="Подробности">
        <Input name="description" maxLength={2000} />
      </Field>
      <FormMessage error={error} />
      <Button type="submit" variant="secondary" disabled={pending} className="w-fit">
        <Plus className="h-4 w-4" />
        Добавить задачу
      </Button>
    </form>
  );
}

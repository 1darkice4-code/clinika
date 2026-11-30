"use client";

import { useRouter } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { useAppointmentUi } from "@/components/admin/appointment-ui";
import { SidePanel } from "@/components/admin/side-panel";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";

export type ClientFormValues = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  birthDate: string;
  internalComment: string;
};

const empty: ClientFormValues = { firstName: "", lastName: "", phone: "", email: "", birthDate: "", internalComment: "" };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

/** Кнопка + панель создания (без clientId) или редактирования клиента. */
export function ClientFormPanel({
  clientId,
  initial = empty,
  trigger,
  triggerVariant = "secondary"
}: {
  clientId?: string;
  initial?: ClientFormValues;
  trigger: ReactNode;
  triggerVariant?: "primary" | "secondary";
}) {
  const router = useRouter();
  const { notify } = useAppointmentUi();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(
      (Object.keys(empty) as (keyof ClientFormValues)[]).map((key) => [key, String(form.get(key) ?? "").trim()])
    );
    setPending(true);
    setError(null);
    try {
      const response = await fetch(clientId ? `/api/admin/clients/${clientId}` : "/api/admin/clients", {
        method: clientId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить клиента");
      setOpen(false);
      notify(clientId ? "Данные клиента сохранены" : "Клиент добавлен");
      if (clientId) router.refresh();
      else router.push(`/admin/clients/${data.clientId}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить клиента");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button type="button" variant={triggerVariant} className="h-10" onClick={() => setOpen(true)}>
        {trigger}
      </Button>
      {open && (
        <SidePanel title={clientId ? "Данные клиента" : "Новый клиент"} onClose={() => setOpen(false)}>
          <form className="grid gap-4" onSubmit={submit}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Имя">
                <Input name="firstName" required minLength={2} maxLength={80} defaultValue={initial.firstName} autoFocus />
              </Field>
              <Field label="Фамилия">
                <Input name="lastName" maxLength={80} defaultValue={initial.lastName} />
              </Field>
            </div>
            <Field label="Телефон">
              <Input name="phone" type="tel" required defaultValue={initial.phone} placeholder="+7 914 123-45-67" />
            </Field>
            <Field label="Email">
              <Input name="email" type="email" defaultValue={initial.email} />
            </Field>
            <Field label="Дата рождения">
              <Input name="birthDate" type="date" lang="ru" defaultValue={initial.birthDate} className="w-44" />
            </Field>
            <Field label="Комментарий (виден только сотрудникам)">
              <Textarea name="internalComment" maxLength={2000} defaultValue={initial.internalComment} />
            </Field>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={pending}>
                {pending ? "Сохраняем…" : "Сохранить"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Отмена
              </Button>
            </div>
          </form>
        </SidePanel>
      )}
    </>
  );
}

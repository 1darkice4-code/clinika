"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { MessageSquarePlus, UserPlus } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { ClientPicker, type PickedClient } from "@/components/admin/client-picker";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import type { BookingServiceOption } from "@/domain/booking/admin-booking-options";

export function LeadForm({
  services,
  channels,
  staff,
  currentUserId,
  today,
  initialClient
}: {
  services: BookingServiceOption[];
  channels: { id: string; name: string }[];
  staff: { id: string; name: string }[];
  currentUserId: string;
  today: string;
  initialClient?: PickedClient | null;
}) {
  const router = useRouter();
  const [client, setClient] = useState<PickedClient | null>(initialClient ?? null);
  const [creatingClient, setCreatingClient] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groups = useMemo(() => {
    const map = new Map<string, BookingServiceOption[]>();
    for (const item of services) map.set(item.category, [...(map.get(item.category) ?? []), item]);
    return [...map.entries()];
  }, [services]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const payload = {
      clientId: creatingClient ? undefined : client?.id,
      newClient: creatingClient
        ? { firstName: text("newFirstName"), phone: text("newPhone") }
        : undefined,
      serviceId: text("serviceId") || null,
      comment: text("comment"),
      preferredContactTime: text("preferredContactTime"),
      channelId: text("channelId") || null,
      assignedUserId: text("assignedUserId") || null,
      status: text("status") || "NEW",
      nextContactDate: text("nextContactDate"),
      nextContactTime: text("nextContactTime")
    };
    setPending(true);
    setError(null);
    try {
      const data = await apiSend<{ lead: { publicNumber: string } }>(
        "/api/admin/leads",
        "POST",
        payload
      );
      router.push(`/admin/leads?q=${encodeURIComponent(data.lead.publicNumber)}`);
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6">
      <section className="grid gap-3">
        <h2 className="text-base font-semibold">1. Клиент</h2>
        {creatingClient ? (
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Имя *">
              <Input name="newFirstName" required maxLength={80} autoComplete="off" />
            </Field>
            <Field label="Телефон *">
              <Input
                name="newPhone"
                required
                type="tel"
                maxLength={32}
                placeholder="+7 914 000-00-00"
              />
            </Field>
          </div>
        ) : (
          <ClientPicker value={client} onChange={setClient} />
        )}
        <button
          type="button"
          onClick={() => setCreatingClient((value) => !value)}
          className="inline-flex w-fit items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          <UserPlus className="h-4 w-4" />
          {creatingClient ? "Выбрать из базы" : "Новый клиент"}
        </button>
      </section>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">2. Что нужно клиенту</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Услуга" hint="Если клиент уже знает, что хочет">
            <Select name="serviceId" defaultValue="">
              <option value="">Не выбрана</option>
              {groups.map(([category, items]) => (
                <optgroup key={category} label={category}>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Откуда обратился" hint="Для отчёта по рекламе">
            <Select name="channelId" defaultValue="">
              <option value="">Звонок / не знаю</option>
              {channels.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Комментарий" hint="Вопрос клиента, пожелания, о чём договорились">
          <Textarea name="comment" maxLength={1000} />
        </Field>
      </section>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">3. Кто и когда свяжется</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Статус">
            <Select name="status" defaultValue="NEW">
              <option value="NEW">Новая</option>
              <option value="IN_PROGRESS">В работе</option>
              <option value="WAITING_FOR_CLIENT">Ждём клиента</option>
            </Select>
          </Field>
          <Field label="Ответственный">
            <Select name="assignedUserId" defaultValue={currentUserId}>
              <option value="">Не назначен</option>
              {staff.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Удобное время для звонка">
            <Input name="preferredContactTime" maxLength={120} placeholder="после 18:00" />
          </Field>
          <Field label="Связаться" hint="Появится задача ответственному">
            <Input name="nextContactDate" type="date" min={today} />
          </Field>
          <Field label="Во сколько">
            <Input name="nextContactTime" type="time" defaultValue="10:00" />
          </Field>
        </div>
      </section>

      <FormMessage error={error} />
      <Button type="submit" disabled={pending || (!client && !creatingClient)} className="w-fit">
        <MessageSquarePlus className="h-4 w-4" />
        Сохранить обращение
      </Button>
    </form>
  );
}

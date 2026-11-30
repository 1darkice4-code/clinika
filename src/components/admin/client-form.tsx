"use client";

import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { ApiError, apiSend, errorMessage } from "@/components/admin/api-client";
import { ClientPicker, type PickedClient } from "@/components/admin/client-picker";
import { Checkbox, Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";

export type ClientFormValues = {
  id?: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  birthDate: string;
  preferredContactMethod: "PHONE" | "EMAIL" | "TELEGRAM" | "WHATSAPP";
  internalComment: string;
  tagNames: string[];
  referredBy: PickedClient | null;
  assignedUserId: string | null;
  personalDataConsent: boolean;
  marketingConsent: boolean;
};

const contactLabels = {
  PHONE: "Звонок",
  WHATSAPP: "WhatsApp",
  TELEGRAM: "Telegram",
  EMAIL: "Email"
} as const;

export function ClientForm({
  initial,
  channels,
  users
}: {
  initial?: ClientFormValues;
  channels: { id: string; name: string }[];
  users: { id: string; name: string }[];
}) {
  const router = useRouter();
  const editing = Boolean(initial?.id);
  const [referredBy, setReferredBy] = useState<PickedClient | null>(initial?.referredBy ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const payload = {
      firstName: text("firstName"),
      lastName: text("lastName"),
      phone: text("phone"),
      email: text("email"),
      birthDate: text("birthDate"),
      preferredContactMethod: text("preferredContactMethod") || "PHONE",
      internalComment: text("internalComment"),
      tagNames: text("tags")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      referredByClientId: referredBy?.id ?? null,
      assignedUserId: text("assignedUserId") || null,
      channelId: editing ? undefined : text("channelId") || null,
      personalDataConsent: form.get("personalDataConsent") === "on",
      marketingConsent: form.get("marketingConsent") === "on"
    };
    setPending(true);
    setError(null);
    setDuplicateId(null);
    setSuccess(null);
    try {
      if (editing) {
        await apiSend(`/api/admin/clients/${initial!.id}`, "PATCH", payload);
        setSuccess("Сохранено");
        router.refresh();
      } else {
        const data = await apiSend<{ client: { id: string } }>(
          "/api/admin/clients",
          "POST",
          payload
        );
        router.push(`/admin/clients/${data.client.id}`);
      }
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && typeof err.data.clientId === "string")
        setDuplicateId(err.data.clientId);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Field label="Имя *">
          <Input
            name="firstName"
            required
            maxLength={80}
            defaultValue={initial?.firstName}
            autoComplete="off"
          />
        </Field>
        <Field label="Фамилия">
          <Input
            name="lastName"
            maxLength={80}
            defaultValue={initial?.lastName}
            autoComplete="off"
          />
        </Field>
        <Field label="Телефон *">
          <Input
            name="phone"
            required
            type="tel"
            maxLength={32}
            defaultValue={initial?.phone}
            placeholder="+7 914 000-00-00"
          />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" maxLength={160} defaultValue={initial?.email} />
        </Field>
        <Field label="Дата рождения">
          <Input name="birthDate" type="date" defaultValue={initial?.birthDate} />
        </Field>
        <Field label="Как удобнее связаться">
          <Select
            name="preferredContactMethod"
            defaultValue={initial?.preferredContactMethod ?? "PHONE"}
          >
            {Object.entries(contactLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {!editing && (
          <Field label="Откуда узнали" hint="Для отчёта по рекламным каналам">
            <Select name="channelId" defaultValue="">
              <option value="">Не знаю / звонок</option>
              {channels.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Ответственный">
          <Select name="assignedUserId" defaultValue={initial?.assignedUserId ?? ""}>
            <option value="">Не назначен</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Теги" hint="Через запятую: VIP, лазер, курс">
          <Input name="tags" maxLength={400} defaultValue={initial?.tagNames.join(", ")} />
        </Field>
      </div>

      <Field label="Кто порекомендовал" hint="Для программы «Приведи подругу»">
        <ClientPicker value={referredBy} onChange={setReferredBy} excludeId={initial?.id} />
      </Field>

      <Field label="Комментарий для сотрудников">
        <Textarea name="internalComment" maxLength={2000} defaultValue={initial?.internalComment} />
      </Field>

      <div className="grid gap-2">
        <Checkbox
          name="personalDataConsent"
          defaultChecked={initial?.personalDataConsent}
          label="Клиент дал согласие на обработку персональных данных"
        />
        <Checkbox
          name="marketingConsent"
          defaultChecked={initial?.marketingConsent}
          label="Клиент согласен получать новости и акции"
        />
      </div>

      <FormMessage error={error} success={success} />
      {duplicateId && (
        <Link
          href={`/admin/clients/${duplicateId}`}
          className="text-sm font-medium text-primary hover:underline"
        >
          Открыть карточку этого клиента
        </Link>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        <Save className="h-4 w-4" />
        {editing ? "Сохранить изменения" : "Добавить клиента"}
      </Button>
    </form>
  );
}

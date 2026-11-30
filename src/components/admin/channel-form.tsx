"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ChannelForm({
  channel
}: {
  channel?: {
    id: string;
    name: string;
    sourceKeys: string[];
    isActive: boolean;
    sortOrder: number;
  };
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      name: String(form.get("name") ?? "").trim(),
      sourceKeys: String(form.get("sourceKeys") ?? "")
        .split(",")
        .map((key) => key.trim())
        .filter(Boolean),
      isActive: form.get("isActive") === "on",
      sortOrder: Number(form.get("sortOrder") ?? 100) || 100
    };
    setPending(true);
    setError(null);
    try {
      if (channel) await apiSend(`/api/admin/marketing/channels/${channel.id}`, "PATCH", payload);
      else {
        await apiSend("/api/admin/marketing/channels", "POST", payload);
        formElement.reset();
      }
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-3 md:grid-cols-[1fr_2fr_120px]">
        <Field label="Название">
          <Input name="name" required maxLength={80} defaultValue={channel?.name} />
        </Field>
        <Field label="Ключи источника" hint="utm_source, домен или свой ключ — через запятую">
          <Input
            name="sourceKeys"
            maxLength={600}
            defaultValue={channel?.sourceKeys.join(", ")}
            placeholder="vk, vk.com"
          />
        </Field>
        <Field label="Порядок">
          <Input
            name="sortOrder"
            type="number"
            min={0}
            max={1000}
            defaultValue={channel?.sortOrder ?? 100}
          />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={channel?.isActive ?? true}
          className="h-4 w-4"
        />
        Показывать в формах
      </label>
      <FormMessage error={error} />
      <Button type="submit" variant="secondary" disabled={pending} className="w-fit">
        <Save className="h-4 w-4" />
        {channel ? "Сохранить канал" : "Добавить канал"}
      </Button>
    </form>
  );
}

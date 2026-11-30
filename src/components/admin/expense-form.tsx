"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { expenseCategoryLabels } from "@/domain/crm/finance-labels";

export function ExpenseForm({
  today,
  channels,
  defaultCategory = "OTHER",
  lockCategory = false
}: {
  today: string;
  channels: { id: string; name: string }[];
  defaultCategory?: keyof typeof expenseCategoryLabels;
  lockCategory?: boolean;
}) {
  const router = useRouter();
  const [category, setCategory] = useState<string>(defaultCategory);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = parseRubles(form.get("amount"));
    if (!amount || amount <= 0) return setError("Укажите сумму");
    setPending(true);
    setError(null);
    try {
      await apiSend("/api/admin/expenses", "POST", {
        category,
        amount,
        spentOn: String(form.get("spentOn") ?? today),
        description: String(form.get("description") ?? "").trim(),
        channelId: category === "MARKETING" ? String(form.get("channelId") ?? "") || null : null
      });
      formElement.reset();
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {!lockCategory && (
          <Field label="Категория">
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              {Object.entries(expenseCategoryLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {category === "MARKETING" && (
          <Field label="Рекламный канал">
            <Select name="channelId" defaultValue="">
              <option value="">Без канала</option>
              {channels.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Сумма, ₽">
          <Input name="amount" inputMode="numeric" required />
        </Field>
        <Field label="Дата">
          <Input name="spentOn" type="date" defaultValue={today} required />
        </Field>
      </div>
      <Field label="Описание">
        <Input name="description" maxLength={300} placeholder="Например: аренда за декабрь" />
      </Field>
      <FormMessage error={error} />
      <Button type="submit" disabled={pending} className="w-fit">
        <Plus className="h-4 w-4" />
        Добавить расход
      </Button>
    </form>
  );
}

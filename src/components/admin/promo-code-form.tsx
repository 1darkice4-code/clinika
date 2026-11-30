"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

export function PromoCodeForm({ today }: { today: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const maxUses = parseRubles(form.get("maxUses"));
    setPending(true);
    setError(null);
    try {
      await apiSend("/api/admin/promo-codes", "POST", {
        code: text("code"),
        description: text("description"),
        discountType: text("discountType"),
        discountValue: parseRubles(form.get("discountValue")) ?? 0,
        validFrom: text("validFrom"),
        validTo: text("validTo"),
        maxUses: maxUses && maxUses > 0 ? maxUses : null,
        onlyNewClients: form.get("onlyNewClients") === "on",
        isActive: true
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
        <Field label="Код *" hint="Например ZIMA30">
          <Input name="code" required maxLength={32} autoComplete="off" className="uppercase" />
        </Field>
        <Field label="Тип скидки">
          <Select name="discountType" defaultValue="PERCENT">
            <option value="PERCENT">Процент</option>
            <option value="FIXED">Сумма, ₽</option>
          </Select>
        </Field>
        <Field label="Размер *">
          <Input name="discountValue" inputMode="numeric" required />
        </Field>
        <Field label="Лимит использований" hint="Пусто — без лимита">
          <Input name="maxUses" inputMode="numeric" />
        </Field>
        <Field label="Действует с">
          <Input name="validFrom" type="date" defaultValue={today} />
        </Field>
        <Field label="Действует по">
          <Input name="validTo" type="date" min={today} />
        </Field>
        <Field label="Описание" className="sm:col-span-2">
          <Input name="description" maxLength={300} placeholder="Для кого и где раздаём" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="onlyNewClients" className="h-4 w-4" />
        Только для новых клиентов (без визитов в клинике)
      </label>
      <FormMessage error={error} />
      <Button type="submit" variant="secondary" disabled={pending} className="w-fit">
        <Plus className="h-4 w-4" />
        Создать промокод
      </Button>
    </form>
  );
}

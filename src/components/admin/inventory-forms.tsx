"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PackagePlus, Save } from "lucide-react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { stockReasonLabels } from "@/domain/crm/finance-labels";

export function InventoryItemForm({
  item
}: {
  item?: {
    id: string;
    name: string;
    unit: string;
    sku: string | null;
    minStock: number;
    isActive: boolean;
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
      unit: String(form.get("unit") ?? "").trim(),
      sku: String(form.get("sku") ?? "").trim(),
      minStock: parseRubles(form.get("minStock")) ?? 0,
      isActive: form.get("isActive") === "on"
    };
    setPending(true);
    setError(null);
    try {
      if (item) await apiSend(`/api/admin/inventory/items/${item.id}`, "PATCH", payload);
      else {
        await apiSend("/api/admin/inventory/items", "POST", payload);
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
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Название *" className="sm:col-span-2">
          <Input
            name="name"
            required
            maxLength={160}
            defaultValue={item?.name}
            placeholder="Релатокс 100 ЕД, гель для УЗИ…"
          />
        </Field>
        <Field label="Единица *">
          <Input name="unit" required maxLength={20} defaultValue={item?.unit ?? "шт"} />
        </Field>
        <Field label="Минимальный остаток" hint="Ниже — пометка «заканчивается»">
          <Input name="minStock" inputMode="numeric" defaultValue={String(item?.minStock ?? 0)} />
        </Field>
        <Field label="Артикул">
          <Input name="sku" maxLength={60} defaultValue={item?.sku ?? ""} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={item?.isActive ?? true}
          className="h-4 w-4"
        />
        Используется
      </label>
      <FormMessage error={error} />
      <Button type="submit" variant="secondary" disabled={pending} className="w-fit">
        <Save className="h-4 w-4" />
        {item ? "Сохранить" : "Добавить позицию"}
      </Button>
    </form>
  );
}

export function StockMovementForm({
  items,
  today,
  appointmentId
}: {
  items: { id: string; name: string; unit: string }[];
  today: string;
  /** Если задано — форма списания материалов на этот визит. */
  appointmentId?: string;
}) {
  const router = useRouter();
  const [reason, setReason] = useState<string>(appointmentId ? "PROCEDURE" : "PURCHASE");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const quantity = Number(String(form.get("quantity") ?? "").replace(",", "."));
    setPending(true);
    setError(null);
    try {
      await apiSend("/api/admin/inventory/movements", "POST", {
        itemId: String(form.get("itemId") ?? ""),
        reason,
        quantity: Math.round(quantity),
        unitCost: reason === "PURCHASE" ? parseRubles(form.get("unitCost")) : null,
        expiresOn: reason === "PURCHASE" ? String(form.get("expiresOn") ?? "") : "",
        appointmentId: appointmentId ?? null,
        comment: String(form.get("comment") ?? "").trim()
      });
      formElement.reset();
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (items.length === 0)
    return <p className="text-sm text-muted-foreground">Сначала добавьте позиции склада.</p>;

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Field label="Позиция *" className="sm:col-span-2">
          <Select name="itemId" required>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.unit})
              </option>
            ))}
          </Select>
        </Field>
        {!appointmentId && (
          <Field label="Операция">
            <Select value={reason} onChange={(event) => setReason(event.target.value)}>
              {Object.entries(stockReasonLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field
          label="Количество *"
          hint={reason === "CORRECTION" ? "Со знаком: −5 или 5" : undefined}
        >
          <Input name="quantity" inputMode="numeric" required />
        </Field>
        {reason === "PURCHASE" && (
          <>
            <Field label="Цена за единицу, ₽">
              <Input name="unitCost" inputMode="numeric" />
            </Field>
            <Field label="Годен до">
              <Input name="expiresOn" type="date" min={today} />
            </Field>
          </>
        )}
      </div>
      <Field label="Комментарий">
        <Input name="comment" maxLength={300} />
      </Field>
      <FormMessage error={error} />
      <Button type="submit" variant="secondary" disabled={pending} className="w-fit">
        <PackagePlus className="h-4 w-4" />
        {appointmentId ? "Списать на визит" : "Провести"}
      </Button>
    </form>
  );
}

"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";

export function AppointmentEditor({
  appointmentId,
  discountAmount,
  promoCode,
  internalComment
}: {
  appointmentId: string;
  discountAmount: number;
  promoCode: string | null;
  internalComment: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get("promoCode") ?? "").trim();
    const discount = parseRubles(form.get("discountAmount"));
    const payload: Record<string, unknown> = {
      internalComment: String(form.get("internalComment") ?? "").trim() || null
    };
    if (code !== (promoCode ?? "")) payload.promoCode = code || null;
    if (code === (promoCode ?? "") && discount !== discountAmount)
      payload.discountAmount = discount ?? 0;
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      await apiSend(`/api/admin/appointments/${appointmentId}`, "PATCH", payload);
      setSuccess("Сохранено");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Промокод" hint="Смена промокода пересчитает скидку">
          <Input
            name="promoCode"
            defaultValue={promoCode ?? ""}
            maxLength={32}
            autoComplete="off"
          />
        </Field>
        <Field label="Скидка, ₽">
          <Input name="discountAmount" inputMode="numeric" defaultValue={String(discountAmount)} />
        </Field>
      </div>
      <Field label="Комментарий для сотрудников">
        <Textarea name="internalComment" defaultValue={internalComment ?? ""} maxLength={2000} />
      </Field>
      <FormMessage error={error} success={success} />
      <Button type="submit" variant="secondary" disabled={pending} className="w-fit">
        <Save className="h-4 w-4" />
        Сохранить
      </Button>
    </form>
  );
}

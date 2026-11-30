"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Gift } from "lucide-react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { ClientPicker, type PickedClient } from "@/components/admin/client-picker";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

/** Продажа подарочного сертификата: покупатель, номинал, кому, срок, способ оплаты. */
export function SellCertificateForm({
  defaultExpiresOn,
  today
}: {
  defaultExpiresOn: string;
  today: string;
}) {
  const router = useRouter();
  const [buyer, setBuyer] = useState<PickedClient | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (!buyer) return setError("Выберите покупателя");
    const amount = parseRubles(form.get("amount"));
    if (!amount || amount <= 0) return setError("Укажите номинал");
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiSend<{ certificate: { number: string } }>(
        "/api/admin/certificates",
        "POST",
        {
          buyerClientId: buyer.id,
          amount,
          recipientName: String(form.get("recipientName") ?? "").trim(),
          expiresOn: String(form.get("expiresOn") ?? ""),
          method: String(form.get("method") ?? "CASH"),
          comment: String(form.get("comment") ?? "").trim()
        }
      );
      setSuccess(`Сертификат ${data.certificate.number} продан — впишите номер в бланк`);
      formElement.reset();
      setBuyer(null);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <Field label="Покупатель *">
        <ClientPicker value={buyer} onChange={setBuyer} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Номинал, ₽ *">
          <Input name="amount" inputMode="numeric" required placeholder="5000" />
        </Field>
        <Field label="Кому" hint="Имя получателя, если известно">
          <Input name="recipientName" maxLength={120} />
        </Field>
        <Field label="Действует до *">
          <Input
            name="expiresOn"
            type="date"
            required
            min={today}
            defaultValue={defaultExpiresOn}
          />
        </Field>
        <Field label="Оплата">
          <Select name="method" defaultValue="CASH">
            <option value="CASH">Наличные</option>
            <option value="CARD">Карта</option>
            <option value="TRANSFER">Перевод</option>
            <option value="ONLINE">Онлайн</option>
            <option value="OTHER">Другое</option>
          </Select>
        </Field>
      </div>
      <Field label="Комментарий">
        <Input name="comment" maxLength={500} />
      </Field>
      <FormMessage error={error} success={success} />
      <Button type="submit" disabled={pending} className="w-fit">
        <Gift className="h-4 w-4" />
        Продать сертификат
      </Button>
    </form>
  );
}

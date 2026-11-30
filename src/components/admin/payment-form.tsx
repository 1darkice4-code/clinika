"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Wallet } from "lucide-react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { paymentMethodLabels } from "@/domain/crm/finance-labels";

export function PaymentForm({
  clientId,
  appointmentId,
  packageId,
  defaultAmount,
  today,
  allowRefund = true
}: {
  clientId: string;
  appointmentId?: string;
  packageId?: string;
  defaultAmount?: number;
  today: string;
  allowRefund?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState("CASH");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = parseRubles(form.get("amount"));
    if (!amount || amount <= 0) return setError("Укажите сумму");
    setPending(true);
    setError(null);
    try {
      await apiSend("/api/admin/payments", "POST", {
        clientId,
        appointmentId: appointmentId ?? null,
        packageId: packageId ?? null,
        kind: form.get("kind") ?? "PAYMENT",
        method: form.get("method"),
        amount,
        paidOn: String(form.get("paidOn") ?? ""),
        comment: String(form.get("comment") ?? "").trim(),
        giftCertificateNumber: String(form.get("giftCertificateNumber") ?? "").trim()
      });
      formElement.reset();
      setMethod("CASH");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Сумма, ₽">
          <Input
            name="amount"
            inputMode="numeric"
            required
            defaultValue={defaultAmount && defaultAmount > 0 ? String(defaultAmount) : ""}
          />
        </Field>
        <Field label="Способ">
          <Select name="method" value={method} onChange={(event) => setMethod(event.target.value)}>
            {Object.entries(paymentMethodLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {method === "CERTIFICATE" && (
          <Field label="Номер сертификата" hint="Например, S-7KQ2MX">
            <Input name="giftCertificateNumber" required maxLength={32} autoComplete="off" />
          </Field>
        )}
        <Field label="Дата">
          <Input name="paidOn" type="date" defaultValue={today} max={today} />
        </Field>
        {allowRefund ? (
          <Field label="Операция">
            <Select name="kind" defaultValue="PAYMENT">
              <option value="PAYMENT">Оплата</option>
              <option value="REFUND">Возврат</option>
            </Select>
          </Field>
        ) : (
          <input type="hidden" name="kind" value="PAYMENT" />
        )}
      </div>
      <Field label="Комментарий">
        <Input name="comment" maxLength={500} />
      </Field>
      <FormMessage error={error} />
      <Button type="submit" disabled={pending} className="w-fit">
        <Wallet className="h-4 w-4" />
        Провести
      </Button>
    </form>
  );
}

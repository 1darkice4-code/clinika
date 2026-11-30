"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ticket } from "lucide-react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { ClientPicker, type PickedClient } from "@/components/admin/client-picker";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { paymentMethodLabels } from "@/domain/crm/finance-labels";
import { defaultPackageExpiry, suggestedPackagePrice } from "@/domain/package/client-package";

export type PackageServiceOption = {
  id: string;
  name: string;
  slug: string;
  price: number | null;
  coursePrices: { four: number | null; six: number | null; ten: number | null } | null;
};

export function SellPackageForm({
  services,
  initialClient,
  today
}: {
  services: PackageServiceOption[];
  initialClient?: PickedClient | null;
  today: string;
}) {
  const router = useRouter();
  const [client, setClient] = useState<PickedClient | null>(initialClient ?? null);
  const [serviceId, setServiceId] = useState("");
  const [sessions, setSessions] = useState(6);
  const [price, setPrice] = useState("");
  const [expiresOn, setExpiresOn] = useState(
    defaultPackageExpiry(new Date(`${today}T00:00:00Z`), 6)
      .toISOString()
      .slice(0, 10)
  );
  const [payNow, setPayNow] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function recalc(nextServiceId: string, nextSessions: number) {
    const service = services.find((item) => item.id === nextServiceId);
    if (service) {
      const suggested = suggestedPackagePrice({
        sessions: nextSessions,
        singlePrice: service.price,
        coursePrices: service.coursePrices
      });
      setPrice(suggested === null ? "" : String(suggested));
    }
    setExpiresOn(
      defaultPackageExpiry(new Date(`${today}T00:00:00Z`), nextSessions)
        .toISOString()
        .slice(0, 10)
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = parseRubles(price);
    if (!client) return setError("Выберите клиента");
    if (amount === null) return setError("Укажите цену абонемента");
    const paidAmount = parseRubles(form.get("paidAmount"));
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      await apiSend("/api/admin/packages", "POST", {
        clientId: client.id,
        serviceId,
        totalSessions: sessions,
        price: amount,
        expiresOn,
        comment: String(form.get("comment") ?? "").trim(),
        payment: payNow && paidAmount ? { method: form.get("method"), amount: paidAmount } : null
      });
      setSuccess("Абонемент оформлен");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      {!initialClient && (
        <Field label="Клиент *">
          <ClientPicker value={client} onChange={setClient} />
        </Field>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Field label="Услуга *">
          <Select
            value={serviceId}
            required
            onChange={(event) => {
              setServiceId(event.target.value);
              recalc(event.target.value, sessions);
            }}
          >
            <option value="">Выберите услугу</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Сеансов *">
          <Select
            value={String(sessions)}
            onChange={(event) => {
              const value = Number(event.target.value);
              setSessions(value);
              recalc(serviceId, value);
            }}
          >
            {[2, 3, 4, 5, 6, 8, 10, 12].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Цена, ₽ *" hint="Для лазера подставляется цена курса из прайса">
          <Input
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            inputMode="numeric"
            required
          />
        </Field>
        <Field label="Действует до">
          <Input
            type="date"
            value={expiresOn}
            min={today}
            onChange={(event) => setExpiresOn(event.target.value)}
          />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={payNow}
          onChange={(event) => setPayNow(event.target.checked)}
          className="h-4 w-4"
        />
        Клиент оплачивает сейчас
      </label>
      {payNow && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Field label="Оплачено, ₽">
            <Input name="paidAmount" inputMode="numeric" defaultValue={price} key={price} />
          </Field>
          <Field label="Способ">
            <Select name="method" defaultValue="CASH">
              {Object.entries(paymentMethodLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
      <Field label="Комментарий">
        <Input name="comment" maxLength={500} />
      </Field>
      <FormMessage error={error} success={success} />
      <Button type="submit" disabled={pending} className="w-fit">
        <Ticket className="h-4 w-4" />
        Оформить абонемент
      </Button>
    </form>
  );
}

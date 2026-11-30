"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useAppointmentUi } from "@/components/admin/appointment-ui";
import { SidePanel } from "@/components/admin/side-panel";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";

type ServiceOption = { id: string; name: string; category: string };

/** Заявка вручную: клиент позвонил или написал, но записать его пока некуда. */
export function NewLeadPanel() {
  const router = useRouter();
  const { notify } = useAppointmentUi();
  const [open, setOpen] = useState(false);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || services.length > 0) return;
    fetch("/api/admin/booking-catalog")
      .then((response) => (response.ok ? response.json() : { services: [] }))
      .then((data) => setServices(data.services ?? []))
      .catch(() => undefined);
  }, [open, services.length]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newClient: {
            firstName: String(form.get("firstName") ?? "").trim(),
            phone: String(form.get("phone") ?? "").trim()
          },
          serviceId: String(form.get("serviceId") ?? "") || undefined,
          comment: String(form.get("comment") ?? "").trim() || undefined
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось создать заявку");
      setOpen(false);
      notify("Заявка создана");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось создать заявку");
    } finally {
      setPending(false);
    }
  }

  const categories = [...new Set(services.map((service) => service.category))];

  return (
    <>
      <Button type="button" variant="secondary" className="h-10" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Новая заявка
      </Button>
      {open && (
        <SidePanel
          title="Новая заявка"
          subtitle="Если клиент уже есть в базе с этим телефоном, заявка привяжется к его карточке."
          onClose={() => setOpen(false)}
        >
          <form className="grid gap-4" onSubmit={submit}>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Имя</span>
              <Input name="firstName" required minLength={2} maxLength={80} autoFocus />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Телефон</span>
              <Input name="phone" type="tel" required placeholder="+7 914 123-45-67" />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Услуга</span>
              <Select name="serviceId" defaultValue="">
                <option value="">Не выбрана</option>
                {categories.map((category) => (
                  <optgroup key={category} label={category}>
                    {services
                      .filter((service) => service.category === category)
                      .map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Комментарий</span>
              <Textarea name="comment" maxLength={1000} placeholder="Что хотел клиент, когда перезвонить" />
            </label>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={pending}>
                {pending ? "Сохраняем…" : "Создать заявку"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Отмена
              </Button>
            </div>
          </form>
        </SidePanel>
      )}
    </>
  );
}

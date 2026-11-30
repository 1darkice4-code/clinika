"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, UserPlus } from "lucide-react";
import { apiGet, apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { ClientPicker, type PickedClient } from "@/components/admin/client-picker";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import type { BookingServiceOption } from "@/domain/booking/admin-booking-options";
import { cn } from "@/lib/utils";

type Slot = { time: string; endTime: string; available: boolean };

export function AdminBookingForm({
  services,
  channels,
  today,
  initialClient,
  initialServiceId,
  initialDate,
  initialTime,
  initialSpecialistId,
  leadId
}: {
  services: BookingServiceOption[];
  channels: { id: string; name: string }[];
  today: string;
  initialClient?: PickedClient | null;
  initialServiceId?: string;
  /** Из календаря: день и время, на которые нажали, и выбранный там специалист. */
  initialDate?: string;
  initialTime?: string;
  initialSpecialistId?: string;
  leadId?: string;
}) {
  const router = useRouter();
  const [client, setClient] = useState<PickedClient | null>(initialClient ?? null);
  const [creatingClient, setCreatingClient] = useState(false);
  const [serviceId, setServiceId] = useState(initialServiceId ?? "");
  const [chosenSpecialistId, setSpecialistId] = useState(initialSpecialistId ?? "");
  const [date, setDate] = useState(initialDate ?? today);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [time, setTime] = useState("");
  const [offGrid, setOffGrid] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preferredTime = initialTime ?? "";

  const service = services.find((item) => item.id === serviceId) ?? null;
  // Специалист из календаря подходит, только если он оказывает выбранную услугу.
  const specialistId = service?.performers.some((performer) => performer.id === chosenSpecialistId)
    ? chosenSpecialistId
    : "";
  const groups = useMemo(() => {
    const map = new Map<string, BookingServiceOption[]>();
    for (const item of services) map.set(item.category, [...(map.get(item.category) ?? []), item]);
    return [...map.entries()];
  }, [services]);
  const needsSpecialist = Boolean(service && !service.usesResource);
  const ready = Boolean(service && date && (!needsSpecialist || specialistId));
  const preferredAvailable = Boolean(
    preferredTime && slots?.some((slot) => slot.available && slot.time === preferredTime)
  );

  useEffect(() => {
    setTime("");
    setSlots(null);
    setSlotError(null);
    if (!ready || !service) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ serviceId: service.id, date });
    if (needsSpecialist) params.set("specialistId", specialistId);
    apiGet<{ slots: Slot[] }>(`/api/admin/slots?${params}`, controller.signal)
      .then((data) => {
        setSlots(data.slots);
        const wanted = data.slots.find((slot) => slot.available && slot.time === preferredTime);
        if (wanted) setTime(wanted.time);
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          setSlotError(errorMessage(err, "Не удалось загрузить окна"));
      });
    return () => controller.abort();
  }, [ready, service, date, specialistId, needsSpecialist, preferredTime]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const chosenTime = offGrid ? text("customTime") : time;
    if (!service) return setError("Выберите услугу");
    if (!chosenTime) return setError("Выберите время");
    const payload = {
      clientId: creatingClient ? undefined : client?.id,
      newClient: creatingClient
        ? { firstName: text("newFirstName"), phone: text("newPhone") }
        : undefined,
      serviceId: service.id,
      specialistId: specialistId || null,
      date,
      time: chosenTime,
      allowOffGrid: offGrid,
      status: text("status") || "CONFIRMED",
      promoCode: text("promoCode"),
      discountAmount: parseRubles(form.get("discountAmount")),
      channelId: text("channelId") || null,
      internalComment: text("internalComment"),
      leadId
    };
    setPending(true);
    setError(null);
    try {
      const data = await apiSend<{ appointment: { id: string } }>(
        "/api/admin/appointments",
        "POST",
        payload
      );
      router.push(`/admin/appointments/${data.appointment.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6">
      <section className="grid gap-3">
        <h2 className="text-base font-semibold">1. Клиент</h2>
        {creatingClient ? (
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Имя *">
              <Input name="newFirstName" required maxLength={80} autoComplete="off" />
            </Field>
            <Field label="Телефон *">
              <Input
                name="newPhone"
                required
                type="tel"
                maxLength={32}
                placeholder="+7 914 000-00-00"
              />
            </Field>
            <Field label="Откуда узнали" hint="Для отчёта по рекламе">
              <Select name="channelId" defaultValue="">
                <option value="">Звонок / не знаю</option>
                {channels.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : (
          <ClientPicker value={client} onChange={setClient} />
        )}
        <button
          type="button"
          onClick={() => setCreatingClient((value) => !value)}
          className="inline-flex w-fit items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          <UserPlus className="h-4 w-4" />
          {creatingClient ? "Выбрать из базы" : "Новый клиент"}
        </button>
      </section>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">2. Услуга и исполнитель</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Услуга *">
            <Select
              value={serviceId}
              onChange={(event) => setServiceId(event.target.value)}
              required
            >
              <option value="">Выберите услугу</option>
              {groups.map(([category, items]) => (
                <optgroup key={category} label={category}>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.price !== null
                        ? ` — ${item.price.toLocaleString("ru-RU")} ₽`
                        : ""} · {item.durationMinutes} мин
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          {service && (
            <Field
              label={service.usesResource ? "Оператор аппарата" : "Специалист *"}
              hint={service.usesResource ? "Можно назначить позже" : undefined}
            >
              <Select
                value={specialistId}
                onChange={(event) => setSpecialistId(event.target.value)}
                required={!service.usesResource}
              >
                <option value="">
                  {service.usesResource ? "Не назначен" : "Выберите специалиста"}
                </option>
                {service.performers.map((performer) => (
                  <option key={performer.id} value={performer.id}>
                    {performer.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">3. Дата и время</h2>
        <div className="grid gap-3 md:grid-cols-[220px_1fr]">
          <Field label="Дата *">
            <Input
              type="date"
              value={date}
              min={today}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </Field>
          <div className="grid content-start gap-2">
            <span className="text-sm font-medium">Свободные окна</span>
            {!ready && (
              <p className="text-sm text-muted-foreground">
                Выберите услугу{needsSpecialist ? " и специалиста" : ""}.
              </p>
            )}
            {slotError && <p className="text-sm text-destructive">{slotError}</p>}
            {ready && slots && slots.length === 0 && (
              <p className="text-sm text-muted-foreground">
                В этот день по расписанию окон нет — можно указать своё время.
              </p>
            )}
            {ready && slots && preferredTime && !preferredAvailable && !time && !offGrid && (
              <p className="text-sm text-muted-foreground">
                В {preferredTime} свободного окна нет. Выберите другое окно или отметьте «Указать своё
                время» — время из календаря подставится.
              </p>
            )}
            {slots && slots.length > 0 && !offGrid && (
              <div className="flex flex-wrap gap-2">
                {slots.map((slot) => (
                  <button
                    key={slot.time}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setTime(slot.time)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-sm tabular-nums transition",
                      slot.available
                        ? "hover:border-primary"
                        : "cursor-not-allowed opacity-40 line-through",
                      time === slot.time && "border-primary bg-primary text-primary-foreground"
                    )}
                  >
                    {slot.time}
                  </button>
                ))}
              </div>
            )}
            <label className="mt-1 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={offGrid}
                onChange={(event) => setOffGrid(event.target.checked)}
                className="h-4 w-4"
              />
              Указать своё время (вне сетки, с проверкой пересечений)
            </label>
            {offGrid && (
              <Input
                name="customTime"
                type="time"
                required
                className="w-40"
                defaultValue={preferredTime || undefined}
              />
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="text-base font-semibold">4. Цена и детали</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Статус">
            <Select name="status" defaultValue="CONFIRMED">
              <option value="CONFIRMED">Подтверждена</option>
              <option value="PENDING_CONFIRMATION">Ждёт подтверждения</option>
            </Select>
          </Field>
          <Field label="Промокод" hint="Скидка посчитается автоматически">
            <Input name="promoCode" maxLength={32} autoComplete="off" />
          </Field>
          <Field label="Скидка, ₽" hint="Вместо промокода или поверх него">
            <Input name="discountAmount" inputMode="numeric" placeholder="0" />
          </Field>
          {!creatingClient && (
            <Field label="Откуда пришла запись" hint="Если отличается от первого визита">
              <Select name="channelId" defaultValue="">
                <option value="">Как у клиента</option>
                {channels.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        <Field label="Комментарий для сотрудников">
          <Textarea name="internalComment" maxLength={2000} />
        </Field>
      </section>

      <FormMessage error={error} />
      <Button type="submit" disabled={pending || (!client && !creatingClient)} className="w-fit">
        <CalendarPlus className="h-4 w-4" />
        Записать
      </Button>
    </form>
  );
}

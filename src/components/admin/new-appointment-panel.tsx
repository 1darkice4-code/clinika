"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import type { NewAppointmentPrefill } from "@/components/admin/appointment-ui";
import { useAppointmentUi } from "@/components/admin/appointment-ui";
import { SidePanel } from "@/components/admin/side-panel";
import { SlotPicker } from "@/components/admin/slot-picker";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { clinicTodayKey } from "@/lib/week";

type CatalogService = {
  id: string;
  name: string;
  category: string;
  durationMinutes: number;
  price: number | null;
  priceIsFrom: boolean;
  resourceId: string | null;
  resourceName: string | null;
  specialistIds: string[];
};
type Catalog = { services: CatalogService[]; specialists: { id: string; name: string }[] };
type ClientOption = { id: string; name: string; phone: string; visits?: number };

function formatPrice(service: CatalogService) {
  if (service.price === null) return null;
  return `${service.priceIsFrom ? "от " : ""}${service.price.toLocaleString("ru-RU")} ₽`;
}

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2.5">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-xs text-primary">
          {number}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Chosen({ title, note, onChange }: { title: string; note?: string | null; onChange: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{title}</p>
        {note && <p className="truncate text-xs text-muted-foreground">{note}</p>}
      </div>
      <button type="button" onClick={onChange} className="shrink-0 text-sm font-medium text-primary hover:underline">
        Изменить
      </button>
    </div>
  );
}

export function NewAppointmentPanel({ prefill, onClose }: { prefill: NewAppointmentPrefill; onClose: () => void }) {
  const router = useRouter();
  const { timezone, notify, openAppointment } = useAppointmentUi();

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Клиент
  const [client, setClient] = useState<ClientOption | null>(prefill.client ?? null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ClientOption[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");

  // Услуга и исполнитель
  const [serviceId, setServiceId] = useState<string | null>(prefill.serviceId ?? null);
  const [serviceQuery, setServiceQuery] = useState("");
  const [ownerOnly, setOwnerOnly] = useState(Boolean(prefill.specialistId || prefill.resourceId));
  const [specialistId, setSpecialistId] = useState<string>(prefill.specialistId ?? "");

  // Время
  const [date, setDate] = useState(prefill.date ?? clinicTodayKey(timezone));
  const [startsAtUtc, setStartsAtUtc] = useState<string | null>(null);
  const [comment, setComment] = useState("");

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/booking-catalog")
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить услуги");
        setCatalog(data);
      })
      .catch((reason) => setCatalogError(reason instanceof Error ? reason.message : "Не удалось загрузить услуги"));
  }, []);

  // Поиск клиента с задержкой, чтобы не дёргать сервер на каждую букву.
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/admin/clients/search?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then((response) => response.json())
        .then((data) => setResults(data.clients ?? []))
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const service = catalog?.services.find((item) => item.id === serviceId) ?? null;
  const serviceSpecialists = useMemo(
    () => (catalog && service ? catalog.specialists.filter((item) => service.specialistIds.includes(item.id)) : []),
    [catalog, service]
  );

  // Специалист подставляется сам, если выбора нет или он пришёл из календаря.
  useEffect(() => {
    if (!service || service.resourceId) return;
    if (serviceSpecialists.some((item) => item.id === specialistId)) return;
    setSpecialistId(serviceSpecialists.length === 1 ? serviceSpecialists[0].id : "");
  }, [service, serviceSpecialists, specialistId]);

  const visibleServices = useMemo(() => {
    if (!catalog) return [];
    const term = serviceQuery.trim().toLowerCase();
    return catalog.services.filter((item) => {
      if (ownerOnly && prefill.resourceId && item.resourceId !== prefill.resourceId) return false;
      if (ownerOnly && prefill.specialistId && !item.specialistIds.includes(prefill.specialistId)) return false;
      if (!term) return true;
      return `${item.name} ${item.category}`.toLowerCase().includes(term);
    });
  }, [catalog, serviceQuery, ownerOnly, prefill.resourceId, prefill.specialistId]);

  const groupedServices = useMemo(() => {
    const groups = new Map<string, CatalogService[]>();
    for (const item of visibleServices) {
      groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
    }
    return [...groups.entries()];
  }, [visibleServices]);

  function startCreating() {
    const term = query.trim();
    const looksLikePhone = term.replace(/\D/g, "").length >= 5;
    setFirstName(looksLikePhone ? "" : term);
    setPhone(looksLikePhone ? term : "");
    setCreating(true);
  }

  const clientReady = Boolean(client) || (creating && firstName.trim().length >= 2 && phone.trim().length >= 10);
  const performerReady = Boolean(service) && (Boolean(service?.resourceId) || Boolean(specialistId));
  const canSubmit = clientReady && performerReady && Boolean(startsAtUtc) && !pending;

  async function submit() {
    if (!service || !startsAtUtc) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: client?.id,
          newClient: client ? undefined : { firstName, lastName: lastName || undefined, phone },
          serviceId: service.id,
          specialistId: service.resourceId ? undefined : specialistId,
          startsAtUtc,
          comment: comment || undefined,
          leadId: prefill.leadId
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось создать запись");
      notify("Запись создана");
      router.refresh();
      openAppointment(data.appointmentId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось создать запись");
      setPending(false);
    }
  }

  return (
    <SidePanel
      title="Новая запись"
      subtitle={prefill.leadId ? "Запись по заявке — заявка будет отмечена как «Записан»" : undefined}
      onClose={onClose}
      footer={
        <div className="grid gap-2">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" className="flex-1" disabled={!canSubmit} onClick={submit}>
              {pending ? "Сохраняем…" : "Записать"}
            </Button>
            <Button type="button" variant="secondary" onClick={onClose}>
              Отмена
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-6">
        <Step number={1} title="Клиент">
          {client ? (
            <Chosen
              title={client.name}
              note={client.phone}
              onChange={() => {
                setClient(null);
                setCreating(false);
              }}
            />
          ) : creating ? (
            <div className="grid gap-2 rounded-md border p-3">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  autoFocus
                  placeholder="Имя"
                  aria-label="Имя клиента"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                />
                <Input
                  placeholder="Фамилия (необязательно)"
                  aria-label="Фамилия клиента"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                />
              </div>
              <Input
                type="tel"
                placeholder="Телефон, например +7 914 123-45-67"
                aria-label="Телефон клиента"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="justify-self-start text-sm font-medium text-primary hover:underline"
              >
                ← Искать среди клиентов
              </button>
            </div>
          ) : (
            <div className="grid gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  autoFocus
                  placeholder="Имя или телефон"
                  aria-label="Поиск клиента"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="pl-9"
                />
              </div>
              {results !== null && (
                <div className="overflow-hidden rounded-md border">
                  {results.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setClient(item)}
                      className="flex w-full items-center justify-between gap-3 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{item.name}</span>
                        <span className="block text-xs text-muted-foreground">{item.phone}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">записей: {item.visits ?? 0}</span>
                    </button>
                  ))}
                  {results.length === 0 && (
                    <p className="px-3 py-2 text-sm text-muted-foreground">Такого клиента нет в базе.</p>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={startCreating}
                className="inline-flex items-center gap-2 justify-self-start text-sm font-medium text-primary hover:underline"
              >
                <UserPlus className="h-4 w-4" />
                Новый клиент
              </button>
            </div>
          )}
        </Step>

        <Step number={2} title="Услуга">
          {catalogError && <p className="text-sm text-destructive">{catalogError}</p>}
          {!catalog && !catalogError && <p className="text-sm text-muted-foreground">Загружаем услуги…</p>}
          {catalog && service && (
            <Chosen
              title={service.name}
              note={[`${service.durationMinutes} мин`, formatPrice(service), service.resourceName]
                .filter(Boolean)
                .join(" · ")}
              onChange={() => {
                setServiceId(null);
                setStartsAtUtc(null);
              }}
            />
          )}
          {catalog && !service && (
            <div className="grid gap-2">
              <Input
                placeholder="Найти услугу"
                aria-label="Поиск услуги"
                value={serviceQuery}
                onChange={(event) => setServiceQuery(event.target.value)}
              />
              <div className="max-h-64 overflow-y-auto rounded-md border">
                {groupedServices.map(([category, items]) => (
                  <div key={category}>
                    <p className="sticky top-0 border-b bg-muted px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {category}
                    </p>
                    {items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setServiceId(item.id)}
                        className="flex w-full items-center justify-between gap-3 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted"
                      >
                        <span className="min-w-0 flex-1">{item.name}</span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {[`${item.durationMinutes} мин`, formatPrice(item)].filter(Boolean).join(" · ")}
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
                {groupedServices.length === 0 && (
                  <p className="px-3 py-3 text-sm text-muted-foreground">Ничего не найдено.</p>
                )}
              </div>
              {(prefill.specialistId || prefill.resourceId) && (
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={!ownerOnly}
                    onChange={(event) => setOwnerOnly(!event.target.checked)}
                  />
                  Показать все услуги клиники
                </label>
              )}
            </div>
          )}
          {service && !service.resourceId && (
            <Select
              aria-label="Специалист"
              value={specialistId}
              onChange={(event) => {
                setSpecialistId(event.target.value);
                setStartsAtUtc(null);
              }}
              className={cn(!specialistId && "text-muted-foreground")}
            >
              <option value="">Выберите специалиста</option>
              {serviceSpecialists.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          )}
          {service && !service.resourceId && serviceSpecialists.length === 0 && (
            <p className="text-sm text-destructive">
              Эту услугу пока не оказывает ни один специалист — назначьте её в разделе «Специалисты».
            </p>
          )}
        </Step>

        <Step number={3} title="Дата и время">
          {service && performerReady ? (
            <SlotPicker
              serviceId={service.id}
              specialistId={service.resourceId ? undefined : specialistId}
              timezone={timezone}
              date={date}
              onDateChange={setDate}
              value={startsAtUtc}
              onChange={setStartsAtUtc}
              preferredTime={date === prefill.date ? prefill.time : undefined}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Сначала выберите услугу и специалиста.</p>
          )}
        </Step>

        <Step number={4} title="Комментарий">
          <Textarea
            placeholder="Необязательно: пожелания клиента, детали звонка"
            aria-label="Комментарий к записи"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            className="min-h-20"
          />
        </Step>
      </div>
    </SidePanel>
  );
}

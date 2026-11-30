"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, CalendarPlus, ListPlus, Phone, UserRound, XCircle } from "lucide-react";
import { useCrmUi } from "@/components/admin/crm-ui";
import { SidePanel } from "@/components/admin/side-panel";
import { SlotPicker } from "@/components/admin/slot-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { appointmentStatusClasses, appointmentStatusLabels } from "@/domain/crm/status-labels";
import { zonedDayKey } from "@/lib/week";

type AppointmentStatus = keyof typeof appointmentStatusLabels;

type AppointmentDetail = {
  id: string;
  publicNumber: string;
  status: AppointmentStatus;
  startsAtUtc: string;
  endsAtUtc: string;
  timezone: string;
  price: number | null;
  source: string | null;
  clientComment: string | null;
  internalComment: string | null;
  cancelReason: string | null;
  canWrite: boolean;
  client: { id: string; name: string; phone: string };
  service: { id: string; name: string };
  specialistId: string | null;
  resourceId: string | null;
  performer: string;
  operatorOptions: { id: string; label: string }[] | null;
  history: { id: string; toStatus: AppointmentStatus; reason: string | null; userName: string | null; createdAt: string }[];
};

/** Основное действие для статуса — то, что администратор делает с записью дальше. */
const primaryActions: Partial<Record<AppointmentStatus, { status: AppointmentStatus; label: string }[]>> = {
  PENDING_CONFIRMATION: [{ status: "CONFIRMED", label: "Подтвердить" }],
  RESCHEDULED: [{ status: "CONFIRMED", label: "Подтвердить" }],
  CONFIRMED: [
    { status: "ARRIVED", label: "Клиент пришёл" },
    { status: "NO_SHOW", label: "Не пришёл" }
  ],
  ARRIVED: [{ status: "COMPLETED", label: "Услуга оказана" }]
};
const cancellable: AppointmentStatus[] = ["PENDING_CONFIRMATION", "CONFIRMED"];
const reschedulable: AppointmentStatus[] = ["PENDING_CONFIRMATION", "CONFIRMED", "RESCHEDULED"];

function formatWhen(startsAtUtc: string, endsAtUtc: string, timezone: string) {
  const day = new Intl.DateTimeFormat("ru-RU", {
    timeZone: timezone,
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(new Date(startsAtUtc));
  const time = new Intl.DateTimeFormat("ru-RU", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time.format(new Date(startsAtUtc))}–${time.format(new Date(endsAtUtc))}`;
}

function formatMoment(value: string, timezone: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

export function AppointmentPanel({ appointmentId, onClose }: { appointmentId: string; onClose: () => void }) {
  const router = useRouter();
  const { openNew, openTask, canManageTasks, notify } = useCrmUi();
  const [detail, setDetail] = useState<AppointmentDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "reschedule" | "cancel">("view");

  // Перенос
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  // Отмена
  const [cancelledBy, setCancelledBy] = useState<"CANCELLED_BY_CLIENT" | "CANCELLED_BY_CLINIC">("CANCELLED_BY_CLIENT");

  const load = useCallback(async () => {
    const response = await fetch(`/api/admin/appointments/${appointmentId}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить запись");
    setDetail(data);
  }, [appointmentId]);

  useEffect(() => {
    load().catch((reasonValue) =>
      setLoadError(reasonValue instanceof Error ? reasonValue.message : "Не удалось загрузить запись")
    );
  }, [load]);

  async function act(endpoint: string, payload: Record<string, unknown>, done: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/appointments/${appointmentId}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить изменения");
      await load();
      setMode("view");
      setReason("");
      notify(done);
      router.refresh();
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : "Не удалось сохранить изменения");
    } finally {
      setPending(false);
    }
  }

  if (!detail) {
    return (
      <SidePanel title="Запись" onClose={onClose}>
        <p className="text-sm text-muted-foreground">{loadError ?? "Загружаем…"}</p>
      </SidePanel>
    );
  }

  const actions = detail.canWrite ? (primaryActions[detail.status] ?? []) : [];
  const canCancel = detail.canWrite && cancellable.includes(detail.status);
  const canReschedule = detail.canWrite && reschedulable.includes(detail.status);

  return (
    <SidePanel
      title={detail.client.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <Badge className={appointmentStatusClasses[detail.status]}>{appointmentStatusLabels[detail.status]}</Badge>
          <span>Запись {detail.publicNumber}</span>
        </span>
      }
      onClose={onClose}
      footer={
        mode === "view" && (actions.length > 0 || canReschedule || canCancel) ? (
          <div className="grid gap-2">
            {error && <p className="text-sm text-destructive">{error}</p>}
            {actions.length > 0 && (
              <div className="flex gap-2">
                {actions.map((action, index) => (
                  <Button
                    key={action.status}
                    type="button"
                    className="flex-1"
                    variant={index === 0 ? "primary" : "secondary"}
                    disabled={pending}
                    onClick={() => act("status", { status: action.status }, appointmentStatusLabels[action.status])}
                  >
                    {action.label}
                  </Button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              {canReschedule && (
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  disabled={pending}
                  onClick={() => {
                    setDate(zonedDayKey(new Date(detail.startsAtUtc), detail.timezone));
                    setSlot(null);
                    setError(null);
                    setMode("reschedule");
                  }}
                >
                  <CalendarClock className="h-4 w-4" />
                  Перенести
                </Button>
              )}
              {canCancel && (
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1 text-destructive"
                  disabled={pending}
                  onClick={() => {
                    setError(null);
                    setMode("cancel");
                  }}
                >
                  <XCircle className="h-4 w-4" />
                  Отменить
                </Button>
              )}
            </div>
          </div>
        ) : undefined
      }
    >
      {mode === "reschedule" && (
        <div className="grid gap-4">
          <h3 className="text-sm font-semibold">Перенос записи</h3>
          <p className="text-sm text-muted-foreground">
            Сейчас: {formatWhen(detail.startsAtUtc, detail.endsAtUtc, detail.timezone)}
          </p>
          <SlotPicker
            serviceId={detail.service.id}
            specialistId={detail.resourceId ? undefined : (detail.specialistId ?? undefined)}
            excludeAppointmentId={detail.id}
            timezone={detail.timezone}
            date={date}
            onDateChange={setDate}
            value={slot}
            onChange={setSlot}
          />
          <Input
            placeholder="Причина переноса (необязательно)"
            aria-label="Причина переноса"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button
              type="button"
              className="flex-1"
              disabled={!slot || pending}
              onClick={() => act("reschedule", { startsAtUtc: slot, reason: reason || undefined }, "Запись перенесена")}
            >
              Перенести
            </Button>
            <Button type="button" variant="secondary" onClick={() => setMode("view")}>
              Назад
            </Button>
          </div>
        </div>
      )}

      {mode === "cancel" && (
        <div className="grid gap-4">
          <h3 className="text-sm font-semibold">Отмена записи</h3>
          <div className="grid gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="cancelledBy"
                checked={cancelledBy === "CANCELLED_BY_CLIENT"}
                onChange={() => setCancelledBy("CANCELLED_BY_CLIENT")}
              />
              Отменил клиент
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="cancelledBy"
                checked={cancelledBy === "CANCELLED_BY_CLINIC"}
                onChange={() => setCancelledBy("CANCELLED_BY_CLINIC")}
              />
              Отменила клиника
            </label>
          </div>
          <Input
            autoFocus
            placeholder="Причина (необязательно)"
            aria-label="Причина отмены"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="danger"
              className="flex-1"
              disabled={pending}
              onClick={() => act("status", { status: cancelledBy, reason: reason || undefined }, "Запись отменена")}
            >
              Отменить запись
            </Button>
            <Button type="button" variant="secondary" onClick={() => setMode("view")}>
              Назад
            </Button>
          </div>
        </div>
      )}

      {mode === "view" && (
        <div className="grid gap-5">
          <div className="flex flex-wrap gap-2">
            <a
              href={`tel:${detail.client.phone.replace(/[^\d+]/g, "")}`}
              className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted"
            >
              <Phone className="h-4 w-4" />
              {detail.client.phone}
            </a>
            <Link
              href={`/admin/clients/${detail.client.id}`}
              onClick={onClose}
              className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted"
            >
              <UserRound className="h-4 w-4" />
              Карточка клиента
            </Link>
            <Link
              href={`/admin/appointments/${detail.id}`}
              onClick={onClose}
              className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted"
            >
              Оплата и документы
            </Link>
            {detail.canWrite && (
              <button
                type="button"
                onClick={() =>
                  openNew({
                    client: detail.client,
                    serviceId: detail.service.id,
                    specialistId: detail.resourceId ? undefined : (detail.specialistId ?? undefined)
                  })
                }
                className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted"
              >
                <CalendarPlus className="h-4 w-4" />
                Записать ещё раз
              </button>
            )}
            {canManageTasks && (
              <button
                type="button"
                onClick={() =>
                  openTask({
                    appointmentId: detail.id,
                    context: `${detail.client.name} · запись ${detail.publicNumber}`
                  })
                }
                className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted"
              >
                <ListPlus className="h-4 w-4" />
                Задача
              </button>
            )}
          </div>

          <dl className="divide-y rounded-md border px-3">
            <Row label="Когда">
              <span className="font-medium first-letter:uppercase">
                {formatWhen(detail.startsAtUtc, detail.endsAtUtc, detail.timezone)}
              </span>
            </Row>
            <Row label="Услуга">{detail.service.name}</Row>
            <Row label="Исполнитель">
              {detail.operatorOptions && detail.canWrite ? (
                <Select
                  aria-label="Оператор аппарата"
                  value={detail.specialistId ?? ""}
                  disabled={pending}
                  onChange={(event) =>
                    act("operator", { specialistId: event.target.value || null }, "Оператор обновлён")
                  }
                  className="h-9"
                >
                  <option value="">Оператор не назначен</option>
                  {detail.operatorOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              ) : (
                detail.performer
              )}
            </Row>
            {detail.price !== null && <Row label="Стоимость">{detail.price.toLocaleString("ru-RU")} ₽</Row>}
            {detail.source && <Row label="Источник">{detail.source}</Row>}
            {detail.clientComment && <Row label="От клиента">{detail.clientComment}</Row>}
            {detail.internalComment && <Row label="Комментарий">{detail.internalComment}</Row>}
            {detail.cancelReason && <Row label="Причина отмены">{detail.cancelReason}</Row>}
          </dl>

          <section>
            <h3 className="mb-2 text-sm font-semibold">История</h3>
            <ol className="grid gap-2">
              {detail.history.map((item) => (
                <li key={item.id} className="text-sm">
                  <span className="tabular-nums text-muted-foreground">
                    {formatMoment(item.createdAt, detail.timezone)}
                  </span>{" "}
                  <span className="font-medium">{appointmentStatusLabels[item.toStatus]}</span>
                  {(item.reason || item.userName) && (
                    <span className="text-muted-foreground">
                      {" — "}
                      {[item.reason, item.userName].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </SidePanel>
  );
}

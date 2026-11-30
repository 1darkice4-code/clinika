"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CalendarPlus, ListPlus } from "lucide-react";
import { useCrmUi } from "@/components/admin/crm-ui";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { leadTransitions, OPEN_LEAD_STATUSES } from "@/domain/crm/lead-flow";
import { leadStatusLabels } from "@/domain/crm/status-labels";

type LeadStatus = keyof typeof leadStatusLabels;

/** Как действие называется на кнопке — глаголом, а не названием статуса. */
const actionLabels: Partial<Record<LeadStatus, string>> = {
  IN_PROGRESS: "Взять в работу",
  NO_CONTACT: "Не дозвонились",
  WAITING_FOR_CLIENT: "Ждём ответа клиента",
  DECLINED: "Отказ",
  SPAM: "Спам",
  CLOSED: "Закрыть"
};

type LeadActionsProps = {
  leadId: string;
  publicNumber: string;
  status: LeadStatus;
  client: { id: string; name: string; phone: string };
  serviceId?: string | null;
  specialistId?: string | null;
  canBook: boolean;
};

export function LeadActions({ leadId, publicNumber, status, client, serviceId, specialistId, canBook }: LeadActionsProps) {
  const router = useRouter();
  const { openNew, openTask, canManageTasks, notify } = useCrmUi();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");

  // «Записан» ставится только созданием записи — в ручном списке его нет.
  const next = leadTransitions[status].filter((item) => item !== "BOOKED");
  const isOpen = OPEN_LEAD_STATUSES.includes(status);

  async function setStatus(nextStatus: LeadStatus, comment?: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/leads/${leadId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, reason: comment || undefined })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось обновить статус");
      notify(`Заявка: ${leadStatusLabels[nextStatus].toLowerCase()}`);
      setDeclining(false);
      setReason("");
      router.refresh();
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : "Не удалось обновить статус");
    } finally {
      setPending(false);
    }
  }

  if (declining) {
    return (
      <div className="grid w-64 gap-2">
        <Input
          autoFocus
          placeholder="Причина отказа"
          aria-label="Причина отказа"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="h-9"
        />
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="danger" disabled={pending} onClick={() => setStatus("DECLINED", reason)}>
            Отказ
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => setDeclining(false)}>
            Назад
          </Button>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="grid w-72 gap-1.5">
      <div className="flex gap-2">
        {isOpen && canBook && (
          <Button
            type="button"
            size="sm"
            disabled={pending}
            onClick={() =>
              openNew({
                client,
                leadId,
                serviceId: serviceId ?? undefined,
                specialistId: specialistId ?? undefined
              })
            }
          >
            <CalendarPlus className="h-4 w-4" />
            Записать
          </Button>
        )}
        {next.length > 0 && (
          <Select
            aria-label="Изменить статус заявки"
            value=""
            disabled={pending}
            onChange={(event) => {
              const value = event.target.value as LeadStatus;
              if (!value) return;
              if (value === "DECLINED") setDeclining(true);
              else setStatus(value);
            }}
            className="h-9 min-w-0 flex-1 text-muted-foreground"
          >
            <option value="">Статус…</option>
            {next.map((item) => (
              <option key={item} value={item}>
                {actionLabels[item] ?? leadStatusLabels[item]}
              </option>
            ))}
          </Select>
        )}
        {canManageTasks && isOpen && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-label="Поставить задачу по заявке"
            title="Поставить задачу, например перезвонить"
            className="w-9 shrink-0 px-0"
            onClick={() =>
              openTask({ leadId, context: `${client.name} · заявка ${publicNumber}`, title: "Перезвонить" })
            }
          >
            <ListPlus className="h-4 w-4" />
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

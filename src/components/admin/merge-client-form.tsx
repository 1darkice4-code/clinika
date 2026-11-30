"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Merge } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { ClientPicker, type PickedClient } from "@/components/admin/client-picker";
import { FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";

/** Объединить дубль с этой карточкой: всё переносится сюда, дубль удаляется. */
export function MergeClientForm({
  clientId,
  clientName
}: {
  clientId: string;
  clientName: string;
}) {
  const router = useRouter();
  const [duplicate, setDuplicate] = useState<PickedClient | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function merge() {
    if (!duplicate) return setError("Найдите дубль по телефону или имени");
    const confirmed = window.confirm(
      `Перенести в карточку «${clientName}» все записи, оплаты, абонементы, задачи, заметки и документы клиента «${duplicate.name}» (${duplicate.phone}), а карточку дубля удалить? Отменить объединение нельзя.`
    );
    if (!confirmed) return;
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiSend<{ moved: { appointments: number; payments: number } }>(
        `/api/admin/clients/${clientId}/merge`,
        "POST",
        { duplicateId: duplicate.id }
      );
      setSuccess(`Объединено: записей ${data.moved.appointments}, оплат ${data.moved.payments}`);
      setDuplicate(null);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-3 text-sm">
      <p className="text-muted-foreground">
        Найдите дубль этого клиента. Всё из дубля перейдёт сюда, пустые поля заполнятся из него, а
        его телефон останется в комментарии.
      </p>
      <ClientPicker value={duplicate} onChange={setDuplicate} excludeId={clientId} />
      <FormMessage error={error} success={success} />
      <Button
        type="button"
        variant="secondary"
        disabled={pending || !duplicate}
        onClick={merge}
        className="w-fit"
      >
        <Merge className="h-4 w-4" />
        Объединить с дублем
      </Button>
    </div>
  );
}

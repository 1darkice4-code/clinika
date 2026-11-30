"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiSend, errorMessage } from "@/components/admin/api-client";

export type ClientMessengerLink = {
  id: string;
  label: string;
  linkedOn: string;
  unsubscribedOn: string | null;
};

/** Чаты бота клиники, через которые клиенту уходят напоминания. */
export function ClientMessengers({
  clientId,
  links,
  canWrite
}: {
  clientId: string;
  links: ClientMessengerLink[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function unlink(linkId: string) {
    if (!window.confirm("Отвязать чат? Бот перестанет присылать клиенту напоминания.")) return;
    setPendingId(linkId);
    setError(null);
    try {
      await apiSend(`/api/admin/clients/${clientId}/messengers/${linkId}`, "DELETE");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="grid gap-2 text-sm">
      {links.map((link) => (
        <div
          key={link.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2"
        >
          <span>
            <span className="font-medium">{link.label}</span>{" "}
            <span className="text-muted-foreground">
              {link.unsubscribedOn
                ? `отписался ${link.unsubscribedOn}`
                : `привязан ${link.linkedOn}`}
            </span>
          </span>
          {canWrite && (
            <button
              type="button"
              onClick={() => unlink(link.id)}
              disabled={pendingId === link.id}
              className="text-xs font-medium text-destructive hover:underline disabled:opacity-50"
            >
              Отвязать
            </button>
          )}
        </div>
      ))}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileSignature, Printer } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";

export type AppointmentDocumentRow = {
  kind: string;
  label: string;
  signedId: string | null;
  signedOn: string | null;
};

/** Договор и согласия по записи: открыть для печати и отметить, что пациент подписал. */
export function AppointmentDocuments({
  appointmentId,
  rows,
  canWrite
}: {
  appointmentId: string;
  rows: AppointmentDocumentRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<unknown>) {
    setPending(key);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="grid gap-2 text-sm">
      {rows.map((row) => (
        <div key={row.kind} className="grid gap-1 rounded-md border p-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{row.label}</span>
            <a
              href={`/print/appointments/${appointmentId}/${row.kind}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <Printer className="h-3.5 w-3.5" />
              Печать
            </a>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {row.signedId ? (
              <span className="text-emerald-700">Подписан {row.signedOn}</span>
            ) : (
              <span className="text-muted-foreground">Не подписан</span>
            )}
            {canWrite &&
              (row.signedId ? (
                <button
                  type="button"
                  disabled={pending !== null}
                  onClick={() =>
                    run(row.kind, () =>
                      apiSend(
                        `/api/admin/appointments/${appointmentId}/documents/${row.signedId}`,
                        "DELETE"
                      )
                    )
                  }
                  className="text-muted-foreground hover:underline disabled:opacity-50"
                >
                  Снять отметку
                </button>
              ) : (
                <button
                  type="button"
                  disabled={pending !== null}
                  onClick={() =>
                    run(row.kind, () =>
                      apiSend(`/api/admin/appointments/${appointmentId}/documents`, "POST", {
                        kind: row.kind
                      })
                    )
                  }
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-50"
                >
                  <FileSignature className="h-3.5 w-3.5" />
                  Отметить подписанным
                </button>
              ))}
          </div>
        </div>
      ))}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

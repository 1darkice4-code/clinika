"use client";

import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { AppointmentPanel } from "@/components/admin/appointment-panel";
import { NewAppointmentPanel } from "@/components/admin/new-appointment-panel";

export type NewAppointmentPrefill = {
  date?: string;
  /** HH:MM in the clinic timezone. */
  time?: string;
  specialistId?: string;
  resourceId?: string;
  serviceId?: string;
  client?: { id: string; name: string; phone: string };
  leadId?: string;
};

type AppointmentUi = {
  canWrite: boolean;
  timezone: string;
  openNew: (prefill?: NewAppointmentPrefill) => void;
  openAppointment: (id: string) => void;
  notify: (message: string) => void;
};

const AppointmentUiContext = createContext<AppointmentUi | null>(null);

export function useAppointmentUi(): AppointmentUi {
  const value = useContext(AppointmentUiContext);
  if (!value) throw new Error("useAppointmentUi must be used inside AppointmentUiProvider");
  return value;
}

type PanelState =
  | { kind: "new"; prefill: NewAppointmentPrefill; key: number }
  | { kind: "appointment"; id: string }
  | null;

/**
 * Единая точка для работы с записями из любого раздела CRM: окно новой записи и
 * карточка записи открываются поверх текущей страницы, без перехода.
 */
export function AppointmentUiProvider({
  canWrite,
  timezone,
  children
}: {
  canWrite: boolean;
  timezone: string;
  children: ReactNode;
}) {
  const [panel, setPanel] = useState<PanelState>(null);
  const [toast, setToast] = useState<string | null>(null);

  const openNew = useCallback((prefill: NewAppointmentPrefill = {}) => {
    setPanel({ kind: "new", prefill, key: Date.now() });
  }, []);
  const openAppointment = useCallback((id: string) => setPanel({ kind: "appointment", id }), []);
  const close = useCallback(() => setPanel(null), []);
  const notify = useCallback((message: string) => setToast(message), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo(
    () => ({ canWrite, timezone, openNew, openAppointment, notify }),
    [canWrite, timezone, openNew, openAppointment, notify]
  );

  return (
    <AppointmentUiContext.Provider value={value}>
      {children}
      {panel?.kind === "new" && canWrite && (
        <NewAppointmentPanel key={panel.key} prefill={panel.prefill} onClose={close} />
      )}
      {panel?.kind === "appointment" && (
        <AppointmentPanel key={panel.id} appointmentId={panel.id} onClose={close} />
      )}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm font-medium shadow-xl"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {toast}
        </div>
      )}
    </AppointmentUiContext.Provider>
  );
}

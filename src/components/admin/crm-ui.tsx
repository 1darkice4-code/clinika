"use client";

import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { AppointmentPanel } from "@/components/admin/appointment-panel";
import { NewAppointmentPanel } from "@/components/admin/new-appointment-panel";
import { TaskPanel, type TaskPrefill } from "@/components/admin/task-panel";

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

type CrmUi = {
  /** May create and change appointments. */
  canWrite: boolean;
  canManageTasks: boolean;
  timezone: string;
  openNew: (prefill?: NewAppointmentPrefill) => void;
  openAppointment: (id: string) => void;
  openTask: (prefill?: TaskPrefill) => void;
  notify: (message: string) => void;
};

const CrmUiContext = createContext<CrmUi | null>(null);

export function useCrmUi(): CrmUi {
  const value = useContext(CrmUiContext);
  if (!value) throw new Error("useCrmUi must be used inside CrmUiProvider");
  return value;
}

type PanelState =
  | { kind: "new"; prefill: NewAppointmentPrefill; key: number }
  | { kind: "appointment"; id: string }
  | { kind: "task"; prefill: TaskPrefill; key: number }
  | null;

/**
 * Общие окна CRM для любого раздела: новая запись, карточка записи и задача
 * открываются поверх текущей страницы, без перехода.
 */
export function CrmUiProvider({
  canWrite,
  canManageTasks,
  timezone,
  children
}: {
  canWrite: boolean;
  canManageTasks: boolean;
  timezone: string;
  children: ReactNode;
}) {
  const [panel, setPanel] = useState<PanelState>(null);
  const [toast, setToast] = useState<string | null>(null);

  const openNew = useCallback((prefill: NewAppointmentPrefill = {}) => {
    setPanel({ kind: "new", prefill, key: Date.now() });
  }, []);
  const openAppointment = useCallback((id: string) => setPanel({ kind: "appointment", id }), []);
  const openTask = useCallback((prefill: TaskPrefill = {}) => {
    setPanel({ kind: "task", prefill, key: Date.now() });
  }, []);
  const close = useCallback(() => setPanel(null), []);
  const notify = useCallback((message: string) => setToast(message), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo(
    () => ({ canWrite, canManageTasks, timezone, openNew, openAppointment, openTask, notify }),
    [canWrite, canManageTasks, timezone, openNew, openAppointment, openTask, notify]
  );

  return (
    <CrmUiContext.Provider value={value}>
      {children}
      {panel?.kind === "new" && canWrite && (
        <NewAppointmentPanel key={panel.key} prefill={panel.prefill} onClose={close} />
      )}
      {panel?.kind === "appointment" && (
        <AppointmentPanel key={panel.id} appointmentId={panel.id} onClose={close} />
      )}
      {panel?.kind === "task" && canManageTasks && (
        <TaskPanel key={panel.key} prefill={panel.prefill} onClose={close} />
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
    </CrmUiContext.Provider>
  );
}

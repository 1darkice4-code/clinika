"use client";

import type { ReactNode } from "react";
import { useAppointmentUi } from "@/components/admin/appointment-ui";
import { cn } from "@/lib/utils";

/** Открывает карточку записи в боковой панели поверх текущей страницы. */
export function OpenAppointmentButton({
  appointmentId,
  className,
  children
}: {
  appointmentId: string;
  className?: string;
  children: ReactNode;
}) {
  const { openAppointment } = useAppointmentUi();
  return (
    <button type="button" onClick={() => openAppointment(appointmentId)} className={cn("text-left", className)}>
      {children}
    </button>
  );
}

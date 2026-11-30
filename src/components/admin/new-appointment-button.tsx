"use client";

import type { ReactNode } from "react";
import { type NewAppointmentPrefill, useAppointmentUi } from "@/components/admin/appointment-ui";
import { Button } from "@/components/ui/button";

/** Кнопка «Записать» с предзаполнением (клиент, услуга и т.п.) для серверных страниц. */
export function NewAppointmentButton({
  prefill,
  children,
  variant = "primary"
}: {
  prefill?: NewAppointmentPrefill;
  children: ReactNode;
  variant?: "primary" | "secondary";
}) {
  const { canWrite, openNew } = useAppointmentUi();
  if (!canWrite) return null;
  return (
    <Button type="button" variant={variant} className="h-10" onClick={() => openNew(prefill)}>
      {children}
    </Button>
  );
}

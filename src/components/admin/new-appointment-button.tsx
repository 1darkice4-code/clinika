"use client";

import type { ReactNode } from "react";
import { type NewAppointmentPrefill, useCrmUi } from "@/components/admin/crm-ui";
import { Button } from "@/components/ui/button";

/** Кнопка «Записать» с предзаполнением (клиент, услуга и т.п.) для серверных страниц. */
export function NewAppointmentButton({
  prefill,
  children,
  variant = "primary",
  size = "md"
}: {
  prefill?: NewAppointmentPrefill;
  children: ReactNode;
  variant?: "primary" | "secondary";
  size?: "sm" | "md";
}) {
  const { canWrite, openNew } = useCrmUi();
  if (!canWrite) return null;
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={size === "md" ? "h-10" : undefined}
      onClick={() => openNew(prefill)}
    >
      {children}
    </Button>
  );
}

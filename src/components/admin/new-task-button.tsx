"use client";

import type { ReactNode } from "react";
import { ListPlus } from "lucide-react";
import { useCrmUi } from "@/components/admin/crm-ui";
import type { TaskPrefill } from "@/components/admin/task-panel";
import { Button } from "@/components/ui/button";

/** Кнопка «Задача» с привязкой к клиенту, заявке или записи. */
export function NewTaskButton({
  prefill,
  children,
  variant = "secondary",
  size = "md"
}: {
  prefill?: TaskPrefill;
  children?: ReactNode;
  variant?: "primary" | "secondary";
  size?: "sm" | "md";
}) {
  const { canManageTasks, openTask } = useCrmUi();
  if (!canManageTasks) return null;
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={size === "md" ? "h-10" : undefined}
      onClick={() => openTask(prefill)}
    >
      <ListPlus className="h-4 w-4" />
      {children ?? "Задача"}
    </Button>
  );
}

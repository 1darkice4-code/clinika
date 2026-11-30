"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { Button } from "@/components/ui/button";

/**
 * Кнопка одного действия: запрос к API и обновление страницы. Может спросить
 * подтверждение или причину (окно браузера) — для отмен и удалений.
 */
export function ActionButton({
  url,
  method = "POST",
  body,
  confirmText,
  reasonPrompt,
  children,
  variant = "secondary",
  size = "sm",
  className,
  redirectTo
}: {
  url: string;
  method?: "POST" | "PATCH" | "PUT" | "DELETE";
  body?: Record<string, unknown>;
  confirmText?: string;
  /** Спросить причину — она уйдёт в поле `reason`. */
  reasonPrompt?: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  className?: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (confirmText && !window.confirm(confirmText)) return;
    let payload = body;
    if (reasonPrompt) {
      const reason = window.prompt(reasonPrompt)?.trim();
      if (!reason) return;
      payload = { ...(body ?? {}), reason };
    }
    setPending(true);
    setError(null);
    try {
      await apiSend(url, method, payload);
      if (redirectTo) router.push(redirectTo);
      else router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Не удалось выполнить действие"));
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        onClick={run}
        className={className}
      >
        {children}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

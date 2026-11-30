"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PayrollForm({
  specialistId,
  commissionPercent,
  salaryFixed
}: {
  specialistId: string;
  commissionPercent: number;
  salaryFixed: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      await apiSend(`/api/admin/payroll/${specialistId}`, "PATCH", {
        commissionPercent: parseRubles(form.get("commissionPercent")) ?? 0,
        salaryFixed: parseRubles(form.get("salaryFixed")) ?? 0
      });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-xs">
        <span>Процент</span>
        <Input
          name="commissionPercent"
          inputMode="numeric"
          defaultValue={String(commissionPercent)}
          className="h-9 w-20"
        />
      </label>
      <label className="grid gap-1 text-xs">
        <span>Оклад, ₽</span>
        <Input
          name="salaryFixed"
          inputMode="numeric"
          defaultValue={String(salaryFixed)}
          className="h-9 w-28"
        />
      </label>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        Сохранить
      </Button>
      {error && <span className="w-full text-xs text-destructive">{error}</span>}
    </form>
  );
}

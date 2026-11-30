"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { formatRub } from "@/domain/finance/money";

/** Кнопка «Провести выплату» и отметка о выплате в таблице зарплаты. */
export function PayrollPayout({
  specialistId,
  month,
  total,
  paid
}: {
  specialistId: string;
  month: string;
  total: number;
  paid: { amount: number; on: string } | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(method: "POST" | "DELETE") {
    if (method === "DELETE" && !window.confirm("Отменить выплату? Расход «Зарплата» будет удалён."))
      return;
    if (
      method === "POST" &&
      !window.confirm(`Провести выплату ${formatRub(total)}? Она попадёт в расходы.`)
    )
      return;
    setPending(true);
    setError(null);
    try {
      await apiSend(
        method === "POST"
          ? `/api/admin/payroll/${specialistId}/payout`
          : `/api/admin/payroll/${specialistId}/payout?month=${month}`,
        method,
        method === "POST" ? { month } : undefined
      );
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-1 text-sm">
      {paid ? (
        <>
          <span className="text-emerald-700">
            Выплачено {paid.on} · {formatRub(paid.amount)}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => run("DELETE")}
            className="w-fit text-xs text-muted-foreground hover:underline disabled:opacity-50"
          >
            Отменить выплату
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={pending || total <= 0}
          onClick={() => run("POST")}
          className="w-fit rounded-md border px-3 py-1.5 font-medium hover:bg-muted disabled:opacity-50"
        >
          Провести выплату
        </button>
      )}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}

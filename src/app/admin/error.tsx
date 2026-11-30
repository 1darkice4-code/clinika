"use client";

import Link from "next/link";
import { ShieldAlert } from "lucide-react";

/**
 * Раздел админки не открылся: чаще всего у роли нет доступа (например, администратор
 * открыл «Цены» или «Зарплату» по старой ссылке). Меню остаётся на месте.
 */
export default function AdminError({
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-md border bg-card p-6 text-center shadow-sm">
      <ShieldAlert className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="mt-3 text-lg font-semibold">Раздел не открылся</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Возможно, у вашей роли нет доступа к этому разделу. Если доступ нужен — попросите владельца.
      </p>
      <div className="mt-5 flex justify-center gap-2">
        <Link
          href="/admin"
          className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:brightness-95"
        >
          На обзор
        </Link>
        <button
          type="button"
          onClick={reset}
          className="inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted"
        >
          Повторить
        </button>
      </div>
    </div>
  );
}

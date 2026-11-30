import Link from "next/link";
import { ShieldOff } from "lucide-react";

/** Раздел CRM, на который у сотрудника нет прав: понятное объяснение вместо страницы ошибки. */
export function AccessDenied() {
  return (
    <div className="mx-auto mt-16 grid max-w-md justify-items-center gap-3 text-center">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ShieldOff className="h-6 w-6" />
      </span>
      <h1 className="text-xl font-semibold">Нет доступа к этому разделу</h1>
      <p className="text-sm text-muted-foreground">
        Вашей роли он недоступен. Если он нужен для работы, попросите владельца клиники изменить роль в разделе
        «Пользователи».
      </p>
      <Link href="/admin" className="mt-2 text-sm font-medium text-primary hover:underline">
        На главную CRM
      </Link>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import type { UserStatus } from "@prisma/client/index";
import { useCrmUi } from "@/components/admin/crm-ui";
import { DataTable, type Column } from "@/components/admin/data-table";
import { CheckboxField, Field, FormSection } from "@/components/admin/form-field";
import { PageHeader } from "@/components/admin/page-header";
import { SidePanel } from "@/components/admin/side-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { roleLabel, userStatusClasses, userStatusLabels } from "@/domain/crm/user-labels";

export type UserRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  roles: string[];
  specialistName: string | null;
  lastLogin: string | null;
};

const roleOptions = [
  { code: "OWNER", label: "Владелец", hint: "Полный доступ, включая пользователей и аудит" },
  { code: "ADMIN", label: "Администратор", hint: "Запись, клиенты, заявки, каталог и настройки" },
  { code: "SPECIALIST", label: "Специалист", hint: "Только свой календарь и свои записи" }
];

export function UserCatalog({ rows, currentUserId }: { rows: UserRow[]; currentUserId: string }) {
  const [editing, setEditing] = useState<UserRow | "new" | null>(null);

  const columns: Column<UserRow>[] = [
    {
      key: "name",
      header: "Сотрудник",
      cell: (row) => (
        <span>
          <span className="block font-medium">
            {row.name}
            {row.id === currentUserId && <span className="ml-2 text-xs font-normal text-muted-foreground">это вы</span>}
          </span>
          <span className="block text-xs text-muted-foreground">{row.email}</span>
        </span>
      )
    },
    {
      key: "roles",
      header: "Роль",
      cell: (row) => (
        <span>
          {row.roles.map(roleLabel).join(", ")}
          {row.specialistName && (
            <span className="block text-xs text-muted-foreground">Карточка: {row.specialistName}</span>
          )}
        </span>
      )
    },
    {
      key: "status",
      header: "Доступ",
      cell: (row) => <Badge className={userStatusClasses[row.status]}>{userStatusLabels[row.status]}</Badge>
    },
    {
      key: "login",
      header: "Последний вход",
      className: "whitespace-nowrap text-muted-foreground",
      cell: (row) => row.lastLogin ?? "—"
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (row) => (
        <button
          type="button"
          onClick={() => setEditing(row)}
          className="rounded-md border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted"
        >
          Изменить
        </button>
      )
    }
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ShieldCheck}
        title="Пользователи"
        description="Кто входит в CRM и что ему доступно. Специалиста привяжите к его карточке в разделе «Специалисты»."
        actions={
          <Button type="button" className="h-10" onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4" />
            Новый пользователь
          </Button>
        }
      />
      <DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} minWidth={760} />
      {editing && (
        <UserFormPanel
          key={editing === "new" ? "new" : editing.id}
          user={editing === "new" ? undefined : editing}
          isSelf={editing !== "new" && editing.id === currentUserId}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function UserFormPanel({ user, isSelf, onClose }: { user?: UserRow; isSelf: boolean; onClose: () => void }) {
  const router = useRouter();
  const { notify } = useCrmUi();
  const [roles, setRoles] = useState<string[]>(user?.roles ?? ["ADMIN"]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const blocked = form.get("blocked") === "on";
    setPending(true);
    setError(null);
    try {
      const response = await fetch(user ? `/api/admin/users/${user.id}` : "/api/admin/users", {
        method: user ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(form.get("name") ?? "").trim(),
          email: String(form.get("email") ?? "").trim(),
          phone: String(form.get("phone") ?? "").trim(),
          roleCodes: roles,
          ...(password ? { password } : {}),
          ...(user && user.status !== "DELETED" ? { status: blocked ? "BLOCKED" : "ACTIVE" } : {})
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить пользователя");
      notify(user ? "Пользователь сохранён" : "Пользователь добавлен");
      router.refresh();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить пользователя");
      setPending(false);
    }
  }

  return (
    <SidePanel title={user ? user.name : "Новый пользователь"} subtitle={user?.email} onClose={onClose}>
      <form className="grid gap-6" onSubmit={submit}>
        <FormSection title="Данные">
          <Field label="Имя">
            <Input name="name" required minLength={2} maxLength={160} defaultValue={user?.name} autoFocus={!user} />
          </Field>
          <Field label="Email — логин для входа">
            <Input name="email" type="email" required defaultValue={user?.email} />
          </Field>
          <Field label="Телефон">
            <Input name="phone" type="tel" maxLength={32} defaultValue={user?.phone ?? ""} />
          </Field>
          <Field
            label={user ? "Новый пароль" : "Пароль"}
            hint={user ? "Оставьте пустым, чтобы не менять. Не короче 8 символов." : "Не короче 8 символов. Передайте его сотруднику лично."}
          >
            <Input name="password" type="password" autoComplete="new-password" minLength={8} required={!user} />
          </Field>
        </FormSection>

        <FormSection title="Роль">
          {roleOptions.map((role) => (
            <CheckboxField
              key={role.code}
              label={role.label}
              hint={role.hint}
              checked={roles.includes(role.code)}
              onChange={(checked) =>
                setRoles((current) => (checked ? [...current, role.code] : current.filter((code) => code !== role.code)))
              }
            />
          ))}
          {roles.length === 0 && <p className="text-xs font-medium text-rose-600">Выберите хотя бы одну роль.</p>}
          {isSelf && !roles.includes("OWNER") && user?.roles.includes("OWNER") && (
            <p className="text-xs font-medium text-rose-600">Нельзя снять роль владельца с самого себя.</p>
          )}
        </FormSection>

        {user && user.status !== "DELETED" && !isSelf && (
          <FormSection title="Доступ">
            <CheckboxField
              name="blocked"
              label="Закрыть доступ в CRM"
              hint="Сотрудник не сможет войти, его записи и история сохранятся."
              defaultChecked={user.status === "BLOCKED"}
            />
          </FormSection>
        )}

        <div className="sticky bottom-0 -mx-5 -mb-4 grid gap-2 border-t bg-card px-5 py-3">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={pending || roles.length === 0}>
              {pending ? "Сохраняем…" : user ? "Сохранить" : "Добавить пользователя"}
            </Button>
            <Button type="button" variant="secondary" onClick={onClose}>
              Отмена
            </Button>
          </div>
        </div>
      </form>
    </SidePanel>
  );
}

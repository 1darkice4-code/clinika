"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import { Fragment, useMemo, useState } from "react";
import { AlertTriangle, Plus, Search, Stethoscope } from "lucide-react";
import { useCrmUi } from "@/components/admin/crm-ui";
import { DataTable, type Column } from "@/components/admin/data-table";
import { CheckboxField, Field, FormSection } from "@/components/admin/form-field";
import { PageHeader } from "@/components/admin/page-header";
import { SidePanel } from "@/components/admin/side-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";

export type SpecialistRow = {
  id: string;
  firstName: string;
  lastName: string;
  slug: string;
  position: string;
  specialization: string;
  experienceYears: number;
  education: string;
  certificates: string | null;
  description: string;
  isActive: boolean;
  sortOrder: number;
  userId: string | null;
  userEmail: string | null;
  serviceIds: string[];
};

type ServiceOption = { id: string; name: string; category: string };
type UserOption = { id: string; label: string; linkedSpecialistId: string | null };

type SpecialistCatalogProps = {
  rows: SpecialistRow[];
  services: ServiceOption[];
  users: UserOption[];
  canWrite: boolean;
  emptyState: ReactNode;
};

export function SpecialistCatalog({ rows, services, users, canWrite, emptyState }: SpecialistCatalogProps) {
  const [editing, setEditing] = useState<SpecialistRow | "new" | null>(null);

  const columns: Column<SpecialistRow>[] = [
    {
      key: "name",
      header: "Специалист",
      cell: (row) => (
        <span>
          <span className="block font-medium">
            {row.firstName} {row.lastName}
          </span>
          <span className="block text-xs text-muted-foreground">{row.position}</span>
        </span>
      )
    },
    {
      key: "services",
      header: "Услуги",
      cell: (row) =>
        row.serviceIds.length > 0 ? (
          <span className="tabular-nums">{row.serviceIds.length}</span>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-medium text-rose-600">
            <AlertTriangle className="h-4 w-4" />
            Нет услуг — к нему не записаться
          </span>
        )
    },
    {
      key: "account",
      header: "Вход в CRM",
      cell: (row) => row.userEmail ?? <span className="text-muted-foreground">Не привязан</span>
    },
    {
      key: "status",
      header: "На сайте",
      cell: (row) => <Badge tone={row.isActive ? "success" : "neutral"}>{row.isActive ? "Показан" : "Скрыт"}</Badge>
    },
    {
      key: "actions",
      header: "",
      align: "right",
      hidden: !canWrite,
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
        icon={Stethoscope}
        title="Специалисты"
        description="Кто принимает клиентов: услуги, данные для сайта и вход в CRM. Рабочие часы — в разделе «Расписание»."
        actions={
          canWrite && (
            <Button type="button" className="h-10" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" />
              Новый специалист
            </Button>
          )
        }
      />
      {rows.length === 0 ? <Fragment key="empty">{emptyState}</Fragment> : <DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} minWidth={760} />}
      {editing && (
        <SpecialistFormPanel
          key={editing === "new" ? "new" : editing.id}
          specialist={editing === "new" ? undefined : editing}
          services={services}
          users={users}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/** Выбор услуг: поиск, группы по категориям и «выбрать всю категорию». */
function ServicePicker({
  services,
  selected,
  onChange
}: {
  services: ServiceOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const term = query.trim().toLowerCase();
    const map = new Map<string, ServiceOption[]>();
    for (const service of services) {
      if (term && !`${service.name} ${service.category}`.toLowerCase().includes(term)) continue;
      map.set(service.category, [...(map.get(service.category) ?? []), service]);
    }
    return [...map.entries()];
  }, [services, query]);
  const selectedSet = new Set(selected);

  function toggleMany(ids: string[], on: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    onChange([...next]);
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Найти услугу"
            aria-label="Найти услугу"
            className="h-10 pl-9"
          />
        </div>
        <span className="whitespace-nowrap text-sm text-muted-foreground">Выбрано: {selected.length}</span>
      </div>
      <div className="max-h-80 overflow-y-auto rounded-md border">
        {groups.map(([category, items]) => {
          const ids = items.map((item) => item.id);
          const all = ids.every((id) => selectedSet.has(id));
          return (
            <div key={category}>
              <div className="sticky top-0 flex items-center justify-between border-b bg-muted px-3 py-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{category}</span>
                <button
                  type="button"
                  onClick={() => toggleMany(ids, !all)}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  {all ? "Снять все" : "Выбрать все"}
                </button>
              </div>
              <div className="grid gap-1 px-3 py-2">
                {items.map((item) => (
                  <label key={item.id} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4"
                      checked={selectedSet.has(item.id)}
                      onChange={(event) => toggleMany([item.id], event.target.checked)}
                    />
                    {item.name}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
        {groups.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">Ничего не найдено.</p>}
      </div>
    </div>
  );
}

function SpecialistFormPanel({
  specialist,
  services,
  users,
  onClose
}: {
  specialist?: SpecialistRow;
  services: ServiceOption[];
  users: UserOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { notify } = useCrmUi();
  const [serviceIds, setServiceIds] = useState<string[]>(specialist?.serviceIds ?? []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Учётную запись нельзя привязать к двум специалистам сразу.
  const freeUsers = users.filter((user) => !user.linkedSpecialistId || user.linkedSpecialistId === specialist?.id);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const payload = {
      firstName: text("firstName"),
      lastName: text("lastName"),
      position: text("position"),
      specialization: text("specialization"),
      experienceYears: Number(form.get("experienceYears") || 0),
      description: text("description"),
      education: text("education"),
      certificates: text("certificates") || null,
      userId: text("userId") || null,
      isActive: form.get("isActive") === "on",
      sortOrder: Number(form.get("sortOrder") || 0),
      slug: text("slug") || undefined,
      serviceIds
    };
    setPending(true);
    setError(null);
    try {
      const response = await fetch(specialist ? `/api/admin/specialists/${specialist.id}` : "/api/admin/specialists", {
        method: specialist ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить специалиста");
      notify(specialist ? "Специалист сохранён" : "Специалист добавлен");
      router.refresh();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить специалиста");
      setPending(false);
    }
  }

  return (
    <SidePanel
      title={specialist ? `${specialist.firstName} ${specialist.lastName}` : "Новый специалист"}
      subtitle={
        specialist && (
          <Link href="/admin/schedule" className="text-primary hover:underline">
            Рабочие часы и выходные — в «Расписании»
          </Link>
        )
      }
      onClose={onClose}
    >
      <form className="grid gap-6" onSubmit={submit}>
        <FormSection title="Основное">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Имя">
              <Input name="firstName" required minLength={2} maxLength={80} defaultValue={specialist?.firstName} autoFocus={!specialist} />
            </Field>
            <Field label="Фамилия">
              <Input name="lastName" required minLength={2} maxLength={80} defaultValue={specialist?.lastName} />
            </Field>
          </div>
          <Field label="Должность" hint="Например: врач-косметолог">
            <Input name="position" required minLength={2} maxLength={160} defaultValue={specialist?.position} />
          </Field>
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <Field label="Специализация">
              <Input name="specialization" required minLength={2} maxLength={200} defaultValue={specialist?.specialization} />
            </Field>
            <Field label="Стаж, лет">
              <Input name="experienceYears" type="number" min={0} max={80} defaultValue={specialist?.experienceYears ?? 0} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Услуги">
          <ServicePicker services={services} selected={serviceIds} onChange={setServiceIds} />
          {serviceIds.length === 0 && (
            <p className="text-xs font-medium text-rose-600">Без услуг к специалисту нельзя записаться.</p>
          )}
        </FormSection>

        <FormSection title="Для сайта">
          <Field label="О специалисте">
            <Textarea name="description" required minLength={2} maxLength={2000} defaultValue={specialist?.description} />
          </Field>
          <Field label="Образование">
            <Textarea name="education" required minLength={2} maxLength={1000} defaultValue={specialist?.education} className="min-h-16" />
          </Field>
          <Field label="Сертификаты и курсы">
            <Textarea name="certificates" maxLength={2000} defaultValue={specialist?.certificates ?? ""} className="min-h-16" />
          </Field>
          <CheckboxField name="isActive" label="Показывать на сайте и принимать запись" defaultChecked={specialist?.isActive ?? true} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Порядок в списке" hint="Меньше — выше">
              <Input name="sortOrder" type="number" defaultValue={specialist?.sortOrder ?? 0} />
            </Field>
            <Field label="Адрес страницы" hint={specialist ? `/specialists/${specialist.slug}` : "Пусто — из имени"}>
              <Input name="slug" defaultValue={specialist?.slug ?? ""} pattern="[a-z0-9\-]+" title="Латиница, цифры и дефис" />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Вход в CRM">
          <Field
            label="Учётная запись"
            hint="Специалист с учётной записью видит в CRM свой календарь и свои записи."
          >
            <Select name="userId" defaultValue={specialist?.userId ?? ""}>
              <option value="">Не привязана</option>
              {freeUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.label}
                </option>
              ))}
            </Select>
          </Field>
        </FormSection>

        <div className="sticky bottom-0 -mx-5 -mb-4 grid gap-2 border-t bg-card px-5 py-3">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={pending}>
              {pending ? "Сохраняем…" : specialist ? "Сохранить" : "Добавить специалиста"}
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

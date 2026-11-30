"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import { Fragment, useState } from "react";
import { Plus, Zap } from "lucide-react";
import { useCrmUi } from "@/components/admin/crm-ui";
import { DataTable, type Column } from "@/components/admin/data-table";
import { CheckboxField, Field, FormSection } from "@/components/admin/form-field";
import { PageHeader } from "@/components/admin/page-header";
import { SidePanel } from "@/components/admin/side-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ResourceRow = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  sortOrder: number;
  operatorIds: string[];
  serviceCount: number;
};

type Option = { id: string; name: string };

export function ResourceCatalog({
  rows,
  specialists,
  canWrite,
  emptyState
}: {
  rows: ResourceRow[];
  specialists: Option[];
  canWrite: boolean;
  emptyState: ReactNode;
}) {
  const [editing, setEditing] = useState<ResourceRow | "new" | null>(null);
  const names = new Map(specialists.map((item) => [item.id, item.name]));

  const columns: Column<ResourceRow>[] = [
    { key: "name", header: "Аппарат", className: "font-medium", cell: (row) => row.name },
    {
      key: "operators",
      header: "Кто может работать",
      cell: (row) =>
        row.operatorIds.length > 0 ? (
          row.operatorIds.map((id) => names.get(id) ?? "—").join(", ")
        ) : (
          <span className="text-muted-foreground">Операторы не назначены</span>
        )
    },
    { key: "services", header: "Услуг", className: "tabular-nums", cell: (row) => row.serviceCount },
    {
      key: "status",
      header: "Запись",
      cell: (row) => (
        <Badge tone={row.isActive ? "success" : "neutral"}>{row.isActive ? "Принимает" : "Выключен"}</Badge>
      )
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
        icon={Zap}
        title="Аппараты"
        description="Общее оборудование с единой очередью, например лазер: записи на аппарат не пересекаются, кто бы из операторов их ни вёл."
        actions={
          canWrite && (
            <Button type="button" className="h-10" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" />
              Новый аппарат
            </Button>
          )
        }
      />
      {rows.length === 0 ? <Fragment key="empty">{emptyState}</Fragment> : <DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} minWidth={720} />}
      {editing && (
        <ResourceFormPanel
          key={editing === "new" ? "new" : editing.id}
          resource={editing === "new" ? undefined : editing}
          specialists={specialists}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ResourceFormPanel({
  resource,
  specialists,
  onClose
}: {
  resource?: ResourceRow;
  specialists: Option[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { notify } = useCrmUi();
  const [operatorIds, setOperatorIds] = useState<string[]>(resource?.operatorIds ?? []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const response = await fetch(resource ? `/api/admin/resources/${resource.id}` : "/api/admin/resources", {
        method: resource ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(form.get("name") ?? "").trim(),
          isActive: form.get("isActive") === "on",
          sortOrder: Number(form.get("sortOrder") || 0),
          operatorIds
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить аппарат");
      notify(resource ? "Аппарат сохранён" : "Аппарат добавлен");
      router.refresh();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить аппарат");
      setPending(false);
    }
  }

  return (
    <SidePanel
      title={resource ? resource.name : "Новый аппарат"}
      subtitle={
        <Link href="/admin/schedule" className="text-primary hover:underline">
          Часы работы аппарата — в «Расписании»
        </Link>
      }
      onClose={onClose}
    >
      <form className="grid gap-6" onSubmit={submit}>
        <FormSection title="Основное">
          <Field label="Название">
            <Input name="name" required minLength={2} maxLength={160} defaultValue={resource?.name} autoFocus={!resource} />
          </Field>
          <CheckboxField
            name="isActive"
            label="Принимать запись на аппарат"
            defaultChecked={resource?.isActive ?? true}
          />
          <Field label="Порядок в календаре" hint="Меньше — левее">
            <Input name="sortOrder" type="number" defaultValue={resource?.sortOrder ?? 0} className="w-32" />
          </Field>
        </FormSection>
        <FormSection title="Операторы">
          <p className="-mt-1 text-xs text-muted-foreground">Кого можно назначить исполнителем записи на этот аппарат.</p>
          <div className="grid gap-1.5 rounded-md border p-3">
            {specialists.length === 0 && <p className="text-sm text-muted-foreground">Специалистов пока нет.</p>}
            {specialists.map((specialist) => (
              <CheckboxField
                key={specialist.id}
                label={specialist.name}
                checked={operatorIds.includes(specialist.id)}
                onChange={(checked) =>
                  setOperatorIds((current) =>
                    checked ? [...current, specialist.id] : current.filter((id) => id !== specialist.id)
                  )
                }
              />
            ))}
          </div>
        </FormSection>
        <div className="sticky bottom-0 -mx-5 -mb-4 grid gap-2 border-t bg-card px-5 py-3">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={pending}>
              {pending ? "Сохраняем…" : resource ? "Сохранить" : "Добавить аппарат"}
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

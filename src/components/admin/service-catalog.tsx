"use client";

import { useRouter } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { AlertTriangle, Plus, Sparkles } from "lucide-react";
import { useCrmUi } from "@/components/admin/crm-ui";
import { DataTable, type Column } from "@/components/admin/data-table";
import { CheckboxField, Field, FormSection } from "@/components/admin/form-field";
import { PageHeader } from "@/components/admin/page-header";
import { SidePanel } from "@/components/admin/side-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { formatPrice } from "@/lib/utils";

export type ServiceRow = {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  shortDescription: string;
  fullDescription: string;
  priceFrom: number | null;
  priceExact: number | null;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  contraindications: string | null;
  disclaimer: string | null;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
  requiresResourceId: string | null;
  resourceName: string | null;
  specialistIds: string[];
  specialistNames: string[];
};

type Option = { id: string; name: string };

type ServiceCatalogProps = {
  description: string;
  /** Rendered between the header and the table: alerts and filters. */
  toolbar: ReactNode;
  emptyState: ReactNode;
  rows: ServiceRow[];
  categories: Option[];
  resources: Option[];
  specialists: Option[];
  canWrite: boolean;
};

export function ServiceCatalog({
  description,
  toolbar,
  emptyState,
  rows,
  categories,
  resources,
  specialists,
  canWrite
}: ServiceCatalogProps) {
  const [editing, setEditing] = useState<ServiceRow | "new" | null>(null);

  const columns: Column<ServiceRow>[] = [
    {
      key: "name",
      header: "Услуга",
      cell: (row) => (
        <span>
          <span className="block font-medium">{row.name}</span>
          <span className="block text-xs text-muted-foreground">{row.categoryName}</span>
        </span>
      )
    },
    {
      key: "duration",
      header: "Время",
      className: "whitespace-nowrap tabular-nums",
      cell: (row) => `${row.durationMinutes} мин`
    },
    {
      key: "price",
      header: "Цена",
      className: "whitespace-nowrap tabular-nums",
      cell: (row) => formatPrice(row.priceFrom, row.priceExact)
    },
    {
      key: "who",
      header: "Кто оказывает",
      className: "max-w-xs",
      cell: (row) =>
        row.requiresResourceId ? (
          <span>Аппарат: {row.resourceName ?? "—"}</span>
        ) : row.specialistNames.length > 0 ? (
          row.specialistNames.join(", ")
        ) : (
          <span className="inline-flex items-center gap-1.5 font-medium text-rose-600">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Никто — записать нельзя
          </span>
        )
    },
    {
      key: "status",
      header: "На сайте",
      cell: (row) => (
        <span className="flex flex-wrap gap-1">
          <Badge tone={row.isActive ? "success" : "neutral"}>{row.isActive ? "Показана" : "Скрыта"}</Badge>
          {row.isFeatured && <Badge tone="primary">На главной</Badge>}
        </span>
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
        icon={Sparkles}
        title="Услуги и цены"
        description={description}
        actions={
          canWrite && (
            <Button type="button" className="h-10" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" />
              Новая услуга
            </Button>
          )
        }
      />
      {toolbar}
      {rows.length === 0 ? (
        emptyState
      ) : (
        <DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} minWidth={900} />
      )}
      {editing && (
        <ServiceFormPanel
          key={editing === "new" ? "new" : editing.id}
          service={editing === "new" ? undefined : editing}
          categories={categories}
          resources={resources}
          specialists={specialists}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function numberOrNull(value: FormDataEntryValue | null) {
  const raw = String(value ?? "").trim();
  return raw ? Number(raw) : null;
}

function ServiceFormPanel({
  service,
  categories,
  resources,
  specialists,
  onClose
}: {
  service?: ServiceRow;
  categories: Option[];
  resources: Option[];
  specialists: Option[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { notify } = useCrmUi();
  const [onResource, setOnResource] = useState(Boolean(service?.requiresResourceId));
  const [specialistIds, setSpecialistIds] = useState<string[]>(service?.specialistIds ?? []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const price = numberOrNull(form.get("price"));
    const priceIsFrom = form.get("priceIsFrom") === "on";
    const payload = {
      name: String(form.get("name") ?? "").trim(),
      categoryId: String(form.get("categoryId") ?? ""),
      shortDescription: String(form.get("shortDescription") ?? "").trim(),
      fullDescription: String(form.get("fullDescription") ?? "").trim(),
      priceExact: priceIsFrom ? null : price,
      priceFrom: priceIsFrom ? price : null,
      durationMinutes: Number(form.get("durationMinutes")),
      bufferBeforeMinutes: Number(form.get("bufferBeforeMinutes") || 0),
      bufferAfterMinutes: Number(form.get("bufferAfterMinutes") || 0),
      requiresResourceId: onResource ? String(form.get("requiresResourceId") ?? "") || null : null,
      specialistIds: onResource ? undefined : specialistIds,
      isActive: form.get("isActive") === "on",
      isFeatured: form.get("isFeatured") === "on",
      sortOrder: Number(form.get("sortOrder") || 0),
      slug: String(form.get("slug") ?? "").trim() || undefined,
      contraindications: String(form.get("contraindications") ?? "").trim() || null,
      disclaimer: String(form.get("disclaimer") ?? "").trim() || null
    };
    setPending(true);
    setError(null);
    try {
      const response = await fetch(service ? `/api/admin/services/${service.id}` : "/api/admin/services", {
        method: service ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить услугу");
      notify(service ? "Услуга сохранена" : "Услуга добавлена");
      router.refresh();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить услугу");
      setPending(false);
    }
  }

  const price = service?.priceExact ?? service?.priceFrom ?? null;

  return (
    <SidePanel title={service ? service.name : "Новая услуга"} subtitle={service?.categoryName} onClose={onClose}>
      <form className="grid gap-6" onSubmit={submit}>
        <FormSection title="Основное">
          <Field label="Название">
            <Input name="name" required minLength={2} maxLength={160} defaultValue={service?.name} autoFocus={!service} />
          </Field>
          <Field label="Категория">
            <Select name="categoryId" required defaultValue={service?.categoryId ?? categories[0]?.id}>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
        </FormSection>

        <FormSection title="Цена и время">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Цена, ₽" hint="Пусто — «цена по запросу»">
              <Input name="price" type="number" min={0} step={1} defaultValue={price ?? ""} />
            </Field>
            <Field label="Длительность, мин">
              <Input name="durationMinutes" type="number" min={5} step={5} required defaultValue={service?.durationMinutes ?? 30} />
            </Field>
          </div>
          <CheckboxField
            name="priceIsFrom"
            label="Цена «от»"
            hint="На сайте покажется «от 1 000 ₽» — итог зависит от объёма работы"
            defaultChecked={service ? service.priceExact === null && service.priceFrom !== null : false}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Подготовка до, мин" hint="Время между записями до визита">
              <Input name="bufferBeforeMinutes" type="number" min={0} step={5} defaultValue={service?.bufferBeforeMinutes ?? 0} />
            </Field>
            <Field label="Уборка после, мин" hint="Время между записями после визита">
              <Input name="bufferAfterMinutes" type="number" min={0} step={5} defaultValue={service?.bufferAfterMinutes ?? 10} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Кто оказывает">
          <div className="grid gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="performerKind" checked={!onResource} onChange={() => setOnResource(false)} />
              Специалисты — клиент записывается к конкретному врачу
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="performerKind"
                checked={onResource}
                disabled={resources.length === 0}
                onChange={() => setOnResource(true)}
              />
              Аппарат — общая очередь, оператор назначается в записи
            </label>
          </div>
          {onResource ? (
            <Select name="requiresResourceId" required defaultValue={service?.requiresResourceId ?? resources[0]?.id}>
              {resources.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resource.name}
                </option>
              ))}
            </Select>
          ) : (
            <div className="grid gap-1.5 rounded-md border p-3">
              {specialists.length === 0 && (
                <p className="text-sm text-muted-foreground">Сначала добавьте специалиста в разделе «Специалисты».</p>
              )}
              {specialists.map((specialist) => (
                <CheckboxField
                  key={specialist.id}
                  label={specialist.name}
                  checked={specialistIds.includes(specialist.id)}
                  onChange={(checked) =>
                    setSpecialistIds((current) =>
                      checked ? [...current, specialist.id] : current.filter((id) => id !== specialist.id)
                    )
                  }
                />
              ))}
              {specialists.length > 0 && specialistIds.length === 0 && (
                <p className="text-xs font-medium text-rose-600">
                  Без специалиста на услугу нельзя записаться — отметьте хотя бы одного.
                </p>
              )}
            </div>
          )}
        </FormSection>

        <FormSection title="Описание для сайта">
          <Field label="Кратко" hint="Одна-две фразы для карточки услуги">
            <Textarea name="shortDescription" required minLength={2} maxLength={500} defaultValue={service?.shortDescription} className="min-h-16" />
          </Field>
          <Field label="Подробно">
            <Textarea name="fullDescription" required minLength={2} maxLength={5000} defaultValue={service?.fullDescription} />
          </Field>
          <Field label="Противопоказания">
            <Textarea name="contraindications" maxLength={2000} defaultValue={service?.contraindications ?? ""} className="min-h-16" />
          </Field>
          <Field label="Предупреждение мелким шрифтом">
            <Textarea name="disclaimer" maxLength={2000} defaultValue={service?.disclaimer ?? ""} className="min-h-16" />
          </Field>
        </FormSection>

        <FormSection title="Показ на сайте">
          <CheckboxField name="isActive" label="Показывать на сайте и принимать запись" defaultChecked={service?.isActive ?? true} />
          <CheckboxField name="isFeatured" label="Показывать на главной странице" defaultChecked={service?.isFeatured ?? false} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Порядок в списке" hint="Меньше — выше">
              <Input name="sortOrder" type="number" defaultValue={service?.sortOrder ?? 0} />
            </Field>
            <Field label="Адрес страницы" hint={service ? `/services/${service.slug}` : "Пусто — из названия"}>
              <Input name="slug" defaultValue={service?.slug ?? ""} pattern="[a-z0-9\-]+" title="Латиница, цифры и дефис" />
            </Field>
          </div>
        </FormSection>

        <div className="sticky bottom-0 -mx-5 -mb-4 grid gap-2 border-t bg-card px-5 py-3">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={pending}>
              {pending ? "Сохраняем…" : service ? "Сохранить" : "Добавить услугу"}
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

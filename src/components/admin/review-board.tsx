"use client";

import { useRouter } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import { Fragment, useState } from "react";
import { MessageSquareQuote, Plus, Star } from "lucide-react";
import type { ReviewStatus } from "@prisma/client/index";
import { useCrmUi } from "@/components/admin/crm-ui";
import { Field, FormSection } from "@/components/admin/form-field";
import { PageHeader } from "@/components/admin/page-header";
import { SidePanel } from "@/components/admin/side-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { reviewStatusClasses, reviewStatusLabels } from "@/domain/crm/content-labels";
import { cn } from "@/lib/utils";

export type ReviewRow = {
  id: string;
  clientDisplayName: string;
  text: string;
  rating: number;
  reviewDate: string;
  dateLabel: string;
  source: string | null;
  status: ReviewStatus;
  serviceId: string | null;
  serviceName: string | null;
  specialistId: string | null;
  specialistName: string | null;
};

type Option = { id: string; name: string };

const sourceIdeas = ["Яндекс Карты", "2ГИС", "Сайт", "Лично"];

function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className={cn("inline-flex", className)} aria-label={`Оценка ${rating} из 5`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={cn("h-4 w-4", value <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30")}
        />
      ))}
    </span>
  );
}

export function ReviewBoard({
  rows,
  services,
  specialists,
  canWrite,
  toolbar,
  emptyState
}: {
  rows: ReviewRow[];
  services: Option[];
  specialists: Option[];
  canWrite: boolean;
  toolbar: ReactNode;
  emptyState: ReactNode;
}) {
  const router = useRouter();
  const { notify } = useCrmUi();
  const [editing, setEditing] = useState<ReviewRow | "new" | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function setStatus(row: ReviewRow, status: ReviewStatus) {
    setPending(row.id);
    try {
      const response = await fetch(`/api/admin/reviews/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось обновить отзыв");
      notify(status === "PUBLISHED" ? "Отзыв опубликован" : status === "REJECTED" ? "Отзыв снят с сайта" : "Отзыв на модерации");
      router.refresh();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Не удалось обновить отзыв");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        icon={MessageSquareQuote}
        title="Отзывы"
        description="На главной странице сайта показываются шесть последних опубликованных отзывов."
        actions={
          canWrite && (
            <Button type="button" className="h-10" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" />
              Добавить отзыв
            </Button>
          )
        }
      />
      <Fragment key="toolbar">{toolbar}</Fragment>
      {rows.length === 0 ? (
        <Fragment key="empty">{emptyState}</Fragment>
      ) : (
        <div className="grid gap-3">
          {rows.map((row) => (
            <Card key={row.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{row.clientDisplayName}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Stars rating={row.rating} />
                    <span>{row.dateLabel}</span>
                    {row.source && <span>· {row.source}</span>}
                  </p>
                </div>
                <Badge className={reviewStatusClasses[row.status]}>{reviewStatusLabels[row.status]}</Badge>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm">{row.text}</p>
              {(row.serviceName || row.specialistName) && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {[row.serviceName, row.specialistName].filter(Boolean).join(" · ")}
                </p>
              )}
              {canWrite && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {row.status !== "PUBLISHED" && (
                    <Button type="button" size="sm" disabled={pending === row.id} onClick={() => setStatus(row, "PUBLISHED")}>
                      Опубликовать
                    </Button>
                  )}
                  {row.status === "PUBLISHED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={pending === row.id}
                      onClick={() => setStatus(row, "REJECTED")}
                    >
                      Снять с сайта
                    </Button>
                  )}
                  {row.status === "PENDING" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={pending === row.id}
                      onClick={() => setStatus(row, "REJECTED")}
                    >
                      Отклонить
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(row)}>
                    Изменить
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {editing && (
        <ReviewFormPanel
          key={editing === "new" ? "new" : editing.id}
          review={editing === "new" ? undefined : editing}
          services={services}
          specialists={specialists}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ReviewFormPanel({
  review,
  services,
  specialists,
  onClose
}: {
  review?: ReviewRow;
  services: Option[];
  specialists: Option[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { notify, timezone } = useCrmUi();
  const [rating, setRating] = useState(review?.rating ?? 5);
  const [source, setSource] = useState(review?.source ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setPending(true);
    setError(null);
    try {
      const response = await fetch(review ? `/api/admin/reviews/${review.id}` : "/api/admin/reviews", {
        method: review ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientDisplayName: text("clientDisplayName"),
          text: text("text"),
          rating,
          reviewDate: text("reviewDate"),
          source: source.trim(),
          serviceId: text("serviceId") || null,
          specialistId: text("specialistId") || null,
          ...(review ? {} : { status: form.get("publish") === "on" ? "PUBLISHED" : "PENDING" })
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить отзыв");
      notify(review ? "Отзыв сохранён" : "Отзыв добавлен");
      router.refresh();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить отзыв");
      setPending(false);
    }
  }

  return (
    <SidePanel title={review ? "Отзыв" : "Новый отзыв"} subtitle={review?.clientDisplayName} onClose={onClose}>
      <form className="grid gap-6" onSubmit={submit}>
        <FormSection title="Отзыв">
          <Field label="Имя клиента" hint="Как подписать отзыв на сайте, например «Анна К.»">
            <Input name="clientDisplayName" required minLength={2} maxLength={80} defaultValue={review?.clientDisplayName} autoFocus={!review} />
          </Field>
          <div className="grid gap-1.5 text-sm">
            <span className="font-medium">Оценка</span>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-label={`${value} из 5`}
                  onClick={() => setRating(value)}
                  className="rounded p-0.5 hover:bg-muted"
                >
                  <Star className={cn("h-6 w-6", value <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
                </button>
              ))}
            </div>
          </div>
          <Field label="Текст">
            <Textarea name="text" required minLength={2} maxLength={2000} defaultValue={review?.text} className="min-h-32" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Дата отзыва">
              <Input name="reviewDate" type="date" lang="ru" required max={today} defaultValue={review?.reviewDate ?? today} />
            </Field>
            <Field label="Откуда">
              <Input value={source} onChange={(event) => setSource(event.target.value)} maxLength={80} />
            </Field>
          </div>
          <div className="-mt-1 flex flex-wrap gap-1.5">
            {sourceIdeas.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => setSource(idea)}
                className="rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {idea}
              </button>
            ))}
          </div>
        </FormSection>
        <FormSection title="О чём отзыв">
          <Field label="Услуга">
            <Select name="serviceId" defaultValue={review?.serviceId ?? ""}>
              <option value="">Не указана</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Специалист">
            <Select name="specialistId" defaultValue={review?.specialistId ?? ""}>
              <option value="">Не указан</option>
              {specialists.map((specialist) => (
                <option key={specialist.id} value={specialist.id}>
                  {specialist.name}
                </option>
              ))}
            </Select>
          </Field>
        </FormSection>
        {!review && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="publish" defaultChecked className="h-4 w-4" />
            Сразу опубликовать на сайте
          </label>
        )}
        <div className="sticky bottom-0 -mx-5 -mb-4 grid gap-2 border-t bg-card px-5 py-3">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={pending}>
              {pending ? "Сохраняем…" : review ? "Сохранить" : "Добавить отзыв"}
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

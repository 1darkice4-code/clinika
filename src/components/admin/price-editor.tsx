"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { apiSend, errorMessage, parseRubles } from "@/components/admin/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type PriceRowKind = "laser" | "combo" | "cosmetology";

export type PriceRowValues = {
  id: string | null;
  name: string;
  kind: PriceRowKind;
  priceExact: number | null;
  priceFrom: number | null;
  coursePrice4: number | null;
  coursePrice6: number | null;
  coursePrice10: number | null;
  durationMinutes: number;
  isActive: boolean;
  /** Подсказка под названием: «сумма зон 4 980 ₽», «только в CRM». */
  hint?: string;
};

const money = (value: number | null) => (value === null ? "" : String(value));

/** Столбцы строки прайса на широком экране — общие для заголовка и строк. */
const COLUMNS: Record<PriceRowKind, string> = {
  laser: "md:grid-cols-[minmax(9rem,1fr)_6rem_6rem_6rem_6rem_5rem_6.5rem_8.5rem]",
  combo: "md:grid-cols-[minmax(9rem,1fr)_6rem_5rem_6.5rem_8.5rem]",
  cosmetology: "md:grid-cols-[minmax(9rem,1fr)_6rem_6rem_5rem_6.5rem_8.5rem]"
};

const HEADINGS: Record<PriceRowKind, string[]> = {
  laser: ["Зона", "1 сеанс, ₽", "4 сеанса, ₽", "6 сеансов, ₽", "10 сеансов, ₽", "Минут", "", ""],
  combo: ["Комплекс", "Цена, ₽", "Минут", "", ""],
  cosmetology: ["Услуга", "Цена, ₽", "Цена «от», ₽", "Минут", "", ""]
};

/** Заголовки столбцов над строками (на телефоне подписи стоят у каждого поля). */
export function PriceRowsHeader({ kind }: { kind: PriceRowKind }) {
  return (
    <div
      className={cn(
        "hidden gap-2 border-b pb-2 text-xs font-medium text-muted-foreground md:grid",
        COLUMNS[kind]
      )}
    >
      {HEADINGS[kind].map((heading, index) => (
        <span key={index}>{heading}</span>
      ))}
    </div>
  );
}

function PriceInput({ name, label, value }: { name: string; label: string; value: number | null }) {
  return (
    <label className="grid gap-1 text-xs text-muted-foreground">
      <span className="md:sr-only">{label}</span>
      <Input
        name={name}
        aria-label={label}
        inputMode="numeric"
        defaultValue={money(value)}
        className="h-10 w-full tabular-nums"
      />
    </label>
  );
}

/** Строка прайса: сохраняется отдельно, после сохранения сайт сразу показывает новую цену. */
export function ServicePriceRow({ row }: { row: PriceRowValues }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!row.id) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      priceExact: parseRubles(form.get("priceExact")),
      priceFrom: row.kind === "cosmetology" ? parseRubles(form.get("priceFrom")) : null,
      coursePrice4: row.kind === "laser" ? parseRubles(form.get("coursePrice4")) : null,
      coursePrice6: row.kind === "laser" ? parseRubles(form.get("coursePrice6")) : null,
      coursePrice10: row.kind === "laser" ? parseRubles(form.get("coursePrice10")) : null,
      durationMinutes: Number(form.get("durationMinutes")),
      isActive: form.get("isActive") === "on"
    };
    setPending(true);
    setMessage(null);
    try {
      await apiSend(`/api/admin/prices/services/${row.id}`, "PATCH", payload);
      setMessage({ ok: true, text: "Сохранено" });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: errorMessage(err) });
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className={cn(
        "grid grid-cols-2 gap-2 border-b py-3 last:border-b-0 sm:grid-cols-4 md:items-center",
        COLUMNS[row.kind],
        !row.isActive && "opacity-70"
      )}
    >
      <div className="col-span-full md:col-span-1">
        <p className="text-sm font-medium">{row.name}</p>
        {row.hint && <p className="text-xs text-muted-foreground">{row.hint}</p>}
        {!row.id && <p className="text-xs text-destructive">Нет в базе — опубликуйте прайс</p>}
      </div>
      <PriceInput
        name="priceExact"
        label={
          row.kind === "laser" ? "1 сеанс, ₽" : row.kind === "combo" ? "Комплекс, ₽" : "Цена, ₽"
        }
        value={row.priceExact}
      />
      {row.kind === "cosmetology" && (
        <PriceInput name="priceFrom" label="Цена «от», ₽" value={row.priceFrom} />
      )}
      {row.kind === "laser" && (
        <>
          <PriceInput name="coursePrice4" label="4 сеанса, ₽" value={row.coursePrice4} />
          <PriceInput name="coursePrice6" label="6 сеансов, ₽" value={row.coursePrice6} />
          <PriceInput name="coursePrice10" label="10 сеансов, ₽" value={row.coursePrice10} />
        </>
      )}
      <label className="grid gap-1 text-xs text-muted-foreground">
        <span className="md:sr-only">Минут</span>
        <Input
          name="durationMinutes"
          aria-label="Длительность, минут"
          type="number"
          min={5}
          max={480}
          step={5}
          defaultValue={row.durationMinutes}
          className="h-10 w-full tabular-nums"
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isActive" defaultChecked={row.isActive} className="h-4 w-4" />
        На сайте
      </label>
      <Button type="submit" variant="secondary" disabled={pending || !row.id} className="h-10">
        <Save className="h-4 w-4" />
        Сохранить
      </Button>
      {message && (
        <p
          role="status"
          className={cn(
            "col-span-full text-xs",
            message.ok ? "text-emerald-700" : "text-destructive"
          )}
        >
          {message.text}
        </p>
      )}
    </form>
  );
}

export type PromoValues = {
  code: string;
  name: string;
  lastDay: string;
  firstSessionDiscountPercent: number;
  referralDiscountPercent: number;
  isActive: boolean;
};

export function PromoTermsForm({ promo }: { promo: PromoValues }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") ?? "").trim(),
      lastDay: String(form.get("lastDay") ?? ""),
      firstSessionDiscountPercent: Number(form.get("firstSessionDiscountPercent")),
      referralDiscountPercent: Number(form.get("referralDiscountPercent")),
      isActive: form.get("isActive") === "on"
    };
    setPending(true);
    setMessage(null);
    try {
      await apiSend("/api/admin/prices/promo", "PUT", payload);
      setMessage({ ok: true, text: "Сохранено — сайт уже показывает новые условия" });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: errorMessage(err) });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Название</span>
          <Input name="name" defaultValue={promo.name} maxLength={80} required />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Последний день</span>
          <Input name="lastDay" type="date" defaultValue={promo.lastDay} required />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Первый сеанс лазера, −%</span>
          <Input
            name="firstSessionDiscountPercent"
            type="number"
            min={0}
            max={90}
            defaultValue={promo.firstSessionDiscountPercent}
            required
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">«Приведи подругу», −%</span>
          <Input
            name="referralDiscountPercent"
            type="number"
            min={0}
            max={90}
            defaultValue={promo.referralDiscountPercent}
            required
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={promo.isActive}
          className="h-4 w-4"
        />
        Акция идёт: баннеры на сайте и скидка «первый сеанс» по ссылке акции
      </label>
      <p className="text-xs text-muted-foreground">
        Код акции в рекламных ссылках: <code>{promo.code}</code> — он не меняется, чтобы ссылки
        продолжали работать.
      </p>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} className="w-fit">
          <Save className="h-4 w-4" />
          Сохранить акцию
        </Button>
        {message && (
          <span className={cn("text-sm", message.ok ? "text-emerald-700" : "text-destructive")}>
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
}

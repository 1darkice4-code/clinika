import Link from "next/link";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

export type FilterField =
  | { type: "search"; name: string; label: string; value: string; placeholder?: string }
  | { type: "date"; name: string; label: string; value: string }
  | {
      type: "select";
      name: string;
      label: string;
      value: string;
      /** Первый пункт «все» с пустым значением добавляется сам. */
      allLabel?: string;
      options: { value: string; label: string }[];
    }
  | { type: "checkbox"; name: string; label: string; checked: boolean };

/**
 * Фильтры списка обычной GET-формой: работают без JS, ссылка с фильтрами копируется,
 * отправка сбрасывает страницу пагинации.
 */
export function ListFilters({
  action,
  fields,
  active
}: {
  action: string;
  fields: FilterField[];
  /** Есть ли выбранные фильтры — тогда показываем «Сбросить». */
  active: boolean;
}) {
  return (
    <form
      action={action}
      method="get"
      className="flex flex-wrap items-end gap-3 rounded-md border bg-card p-3"
    >
      {fields.map((field) => {
        if (field.type === "checkbox") {
          return (
            <label key={field.name} className="flex h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name={field.name}
                value="1"
                defaultChecked={field.checked}
                className="h-4 w-4"
              />
              {field.label}
            </label>
          );
        }
        return (
          <label key={field.name} className="grid gap-1 text-sm">
            <span className="text-muted-foreground">{field.label}</span>
            {field.type === "select" ? (
              <Select name={field.name} defaultValue={field.value} className="w-48">
                <option value="">{field.allLabel ?? "Все"}</option>
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                name={field.name}
                type={field.type === "date" ? "date" : "search"}
                defaultValue={field.value}
                placeholder={field.type === "search" ? field.placeholder : undefined}
                className={field.type === "date" ? "w-40" : "w-56"}
              />
            )}
          </label>
        );
      })}
      <div className="flex items-center gap-2">
        <Button type="submit" variant="secondary">
          <Filter className="h-4 w-4" />
          Применить
        </Button>
        {active && (
          <Link
            href={action}
            className="inline-flex h-11 items-center rounded-md px-3 text-sm font-medium text-primary hover:underline"
          >
            Сбросить
          </Link>
        )}
      </div>
    </form>
  );
}

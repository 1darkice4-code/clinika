"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string; count?: number };

export type FilterField =
  | { kind: "search"; name: string; placeholder: string }
  | { kind: "select"; name: string; label: string; options: Option[] }
  | { kind: "date"; name: string; label: string };

type ListFiltersProps = {
  basePath: string;
  /** Current values of every filter param (empty string / undefined = not set). */
  values: Record<string, string | undefined>;
  /**
   * Pill tabs for the main slice of the list (status group, period…). The first
   * tab is the default and drops its param, unless `explicit` keeps it in the URL
   * (for pages whose default tab depends on the data).
   */
  tabs?: { name: string; options: Option[]; explicit?: boolean };
  fields?: FilterField[];
};

function buildHref(basePath: string, values: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/**
 * Фильтры списка: применяются сразу при выборе, состояние хранится в адресе
 * страницы — отфильтрованный список можно обновить или переслать ссылкой.
 */
export function ListFilters({ basePath, values, tabs, fields = [] }: ListFiltersProps) {
  const router = useRouter();
  const searchField = fields.find((field) => field.kind === "search");
  const [query, setQuery] = useState(searchField ? (values[searchField.name] ?? "") : "");

  const apply = (patch: Record<string, string | undefined>) => {
    router.push(buildHref(basePath, { ...values, ...patch }));
  };

  // Поиск применяется после короткой паузы, без кнопки «Найти».
  useEffect(() => {
    if (!searchField) return;
    const current = values[searchField.name] ?? "";
    if (query.trim() === current) return;
    const timer = setTimeout(() => apply({ [searchField.name]: query.trim() || undefined }), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const tabValue = tabs ? (values[tabs.name] ?? tabs.options[0]?.value) : undefined;
  const hasExtra = fields.some((field) => values[field.name]);

  return (
    <div className="grid gap-3">
      {tabs && (
        <div className="flex flex-wrap gap-1.5">
          {tabs.options.map((option, index) => (
            <Link
              key={option.value}
              href={buildHref(basePath, {
                ...values,
                [tabs.name]: !tabs.explicit && index === 0 ? undefined : option.value
              })}
              aria-current={tabValue === option.value ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition",
                tabValue === option.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              {option.label}
              {option.count !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-xs tabular-nums",
                    tabValue === option.value ? "bg-white/20" : "bg-muted"
                  )}
                >
                  {option.count}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}

      {fields.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {fields.map((field) => {
            if (field.kind === "search") {
              return (
                <div key={field.name} className="relative w-full max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={field.placeholder}
                    aria-label={field.placeholder}
                    className="h-10 pl-9"
                  />
                </div>
              );
            }
            if (field.kind === "select") {
              return (
                <Select
                  key={field.name}
                  aria-label={field.label}
                  value={values[field.name] ?? ""}
                  onChange={(event) => apply({ [field.name]: event.target.value || undefined })}
                  className="h-10 w-auto min-w-44 max-w-64"
                >
                  <option value="">{field.label}</option>
                  {field.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              );
            }
            return (
              <Input
                key={field.name}
                type="date"
                lang="ru"
                aria-label={field.label}
                title={field.label}
                value={values[field.name] ?? ""}
                onChange={(event) => apply({ [field.name]: event.target.value || undefined })}
                className="h-10 w-40"
              />
            );
          })}
          {hasExtra && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                router.push(buildHref(basePath, tabs ? { [tabs.name]: values[tabs.name] } : {}));
              }}
              className="inline-flex h-10 items-center gap-1 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
              Сбросить
            </button>
          )}
        </div>
      )}
    </div>
  );
}

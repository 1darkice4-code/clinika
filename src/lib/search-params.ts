/** Разбор query-параметров списков CRM: повторённый параметр приходит массивом. */

export type SearchParamValue = string | string[] | undefined;

export function firstParam(value: SearchParamValue): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").trim();
}

/** Дата `ГГГГ-ММ-ДД` или пустая строка, если параметр не похож на дату. */
export function dateKeyParam(value: SearchParamValue): string {
  const raw = firstParam(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
}

/** Значение из списка допустимых или пустая строка. */
export function oneOf<T extends string>(value: SearchParamValue, allowed: readonly T[]): T | "" {
  const raw = firstParam(value);
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : "";
}

export function pageParam(value: SearchParamValue): number {
  return Math.max(1, Number(firstParam(value)) || 1);
}

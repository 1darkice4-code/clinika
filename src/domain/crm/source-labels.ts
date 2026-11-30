const known: Record<string, string> = {
  direct: "Сайт",
  referrer: "Переход с другого сайта",
  seed: "Тестовые данные",
  telegram: "Telegram",
  max: "MAX"
};

/** Человекочитаемое название источника заявки или записи. */
export function sourceLabel(source: string | null | undefined): string {
  if (!source) return "—";
  return known[source] ?? source;
}

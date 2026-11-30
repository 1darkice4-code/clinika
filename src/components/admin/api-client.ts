export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly data: Record<string, unknown>
  ) {
    super(message);
  }
}

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(
      typeof data.error === "string" ? data.error : "Не удалось выполнить запрос",
      response.status,
      data
    );
  }
  return data as T;
}

export async function apiSend<T = Record<string, unknown>>(
  url: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body?: unknown
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return parse<T>(response);
}

export async function apiGet<T = Record<string, unknown>>(
  url: string,
  signal?: AbortSignal
): Promise<T> {
  return parse<T>(await fetch(url, { signal }));
}

export function errorMessage(error: unknown, fallback = "Не удалось сохранить"): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** "1 490" → 1490; пусто → null. */
export function parseRubles(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "")
    .replace(/[\s ₽]/g, "")
    .replace(",", ".");
  if (!text) return null;
  const number = Math.round(Number(text));
  return Number.isFinite(number) ? number : null;
}

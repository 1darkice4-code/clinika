"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { apiGet } from "@/components/admin/api-client";
import { Input } from "@/components/ui/input";

export type PickedClient = { id: string; name: string; phone: string };

/** Поиск клиента по телефону или имени с выпадающим списком. */
export function ClientPicker({
  value,
  onChange,
  placeholder = "Телефон или имя клиента",
  excludeId
}: {
  value: PickedClient | null;
  onChange: (client: PickedClient | null) => void;
  placeholder?: string;
  excludeId?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedClient[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await apiGet<{ clients: PickedClient[] }>(
          `/api/admin/clients/search?q=${encodeURIComponent(query.trim())}`,
          controller.signal
        );
        setResults(data.clients.filter((client) => client.id !== excludeId));
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      controller.abort();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [query, excludeId]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2 text-sm">
        <span>
          <span className="font-medium">{value.name}</span>
          <span className="ml-2 text-muted-foreground">{value.phone}</span>
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-muted"
          aria-label="Выбрать другого клиента"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="pl-9"
      />
      {open && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border bg-card shadow-lg">
          {loading && <p className="px-3 py-2 text-sm text-muted-foreground">Ищем…</p>}
          {!loading && results.length === 0 && (
            <p className="px-3 py-2 text-sm text-muted-foreground">Никого не нашли</p>
          )}
          {results.map((client) => (
            <button
              key={client.id}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(client);
                setQuery("");
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
            >
              <span className="font-medium">{client.name}</span>
              <span className="text-muted-foreground">{client.phone}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

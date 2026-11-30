"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";

/** Теги клиента: добавляются по Enter, снимаются крестиком. */
export function ClientTags({
  clientId,
  tags,
  suggestions,
  canWrite
}: {
  clientId: string;
  tags: string[];
  /** Existing tag names offered as autocomplete. */
  suggestions: string[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(names: string[]) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/clients/${clientId}/tags`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить теги");
      setAdding(false);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить теги");
    } finally {
      setPending(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("tag") ?? "").trim();
    if (!name) return setAdding(false);
    if (tags.some((tag) => tag.toLowerCase() === name.toLowerCase())) return setAdding(false);
    void save([...tags, name]);
  }

  if (!canWrite && tags.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
          {tag}
          {canWrite && (
            <button
              type="button"
              aria-label={`Убрать тег ${tag}`}
              disabled={pending}
              onClick={() => save(tags.filter((item) => item !== tag))}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </span>
      ))}
      {canWrite &&
        (adding ? (
          <form onSubmit={add}>
            <Input
              name="tag"
              autoFocus
              list="client-tag-suggestions"
              maxLength={40}
              placeholder="Тег и Enter"
              aria-label="Новый тег"
              disabled={pending}
              onBlur={(event) => !event.target.value && setAdding(false)}
              className="h-7 w-36 px-2 text-xs"
            />
            <datalist id="client-tag-suggestions">
              {suggestions
                .filter((name) => !tags.includes(name))
                .map((name) => (
                  <option key={name} value={name} />
                ))}
            </datalist>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <Plus className="h-3 w-3" />
            Тег
          </button>
        ))}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}

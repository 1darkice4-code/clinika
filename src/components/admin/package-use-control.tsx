"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ticket } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";

export function PackageUseControl({
  appointmentId,
  packages
}: {
  appointmentId: string;
  packages: { id: string; title: string; remaining: number }[];
}) {
  const router = useRouter();
  const [packageId, setPackageId] = useState(packages[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (packages.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        У клиента нет активных абонементов на эту услугу.
      </p>
    );
  }

  async function use() {
    setPending(true);
    setError(null);
    try {
      await apiSend(`/api/admin/appointments/${appointmentId}/package`, "POST", { packageId });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Select
          value={packageId}
          onChange={(event) => setPackageId(event.target.value)}
          className="max-w-sm"
          aria-label="Абонемент"
        >
          {packages.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title} · осталось {item.remaining}
            </option>
          ))}
        </Select>
        <Button type="button" variant="secondary" onClick={use} disabled={pending}>
          <Ticket className="h-4 w-4" />
          Списать сеанс
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

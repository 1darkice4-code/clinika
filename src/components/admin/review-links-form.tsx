"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ReviewLinks } from "@/domain/retention/messages";

export function ReviewLinksForm({ links }: { links: ReviewLinks }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      await apiSend("/api/admin/settings/review-links", "PATCH", {
        yandex: String(form.get("yandex") ?? "").trim(),
        twoGis: String(form.get("twoGis") ?? "").trim(),
        prodoctorov: String(form.get("prodoctorov") ?? "").trim()
      });
      setSuccess("Сохранено");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Ссылки для отзывов</CardTitle>
        <CardDescription>
          Подставляются в сообщение с просьбой оставить отзыв (раздел «Удержание» и карточка
          визита).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Яндекс Карты">
              <Input
                name="yandex"
                type="url"
                defaultValue={links.yandex ?? ""}
                placeholder="https://yandex.ru/maps/org/…"
              />
            </Field>
            <Field label="2ГИС">
              <Input
                name="twoGis"
                type="url"
                defaultValue={links.twoGis ?? ""}
                placeholder="https://2gis.ru/chita/firm/…"
              />
            </Field>
            <Field label="ПроДокторов">
              <Input
                name="prodoctorov"
                type="url"
                defaultValue={links.prodoctorov ?? ""}
                placeholder="https://prodoctorov.ru/chita/lpu/…"
              />
            </Field>
          </div>
          <FormMessage error={error} success={success} />
          <Button type="submit" variant="secondary" disabled={pending} className="w-fit">
            <Save className="h-4 w-4" />
            Сохранить ссылки
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

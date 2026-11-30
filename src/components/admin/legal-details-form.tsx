"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";

export type LegalDetails = {
  ogrn: string | null;
  medicalLicense: string | null;
  signatoryName: string | null;
  signatoryPosition: string | null;
  signatoryBasis: string | null;
};

export function LegalDetailsForm({ details }: { details: LegalDetails }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      await apiSend("/api/admin/settings/legal-details", "PATCH", {
        ogrn: text("ogrn"),
        medicalLicense: text("medicalLicense"),
        signatoryName: text("signatoryName"),
        signatoryPosition: text("signatoryPosition"),
        signatoryBasis: text("signatoryBasis")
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
        <CardTitle>Реквизиты для договоров</CardTitle>
        <CardDescription>
          Подставляются в договор на платные медицинские услуги и информированные согласия, которые
          печатаются из карточки записи. Юридическое название, ИНН, адрес и телефон берутся из
          основных настроек выше.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="ОГРН / ОГРНИП">
              <Input
                name="ogrn"
                inputMode="numeric"
                defaultValue={details.ogrn ?? ""}
                maxLength={15}
              />
            </Field>
            <Field label="Подписант — ФИО" hint="Полностью, в именительном падеже">
              <Input
                name="signatoryName"
                defaultValue={details.signatoryName ?? ""}
                maxLength={160}
              />
            </Field>
            <Field
              label="Должность подписанта"
              hint="Как в подписи: «директор», «главный врач»"
            >
              <Input
                name="signatoryPosition"
                defaultValue={details.signatoryPosition ?? ""}
                maxLength={160}
              />
            </Field>
            <Field label="Действует на основании" hint="«Устава», «доверенности № … от …»">
              <Input
                name="signatoryBasis"
                defaultValue={details.signatoryBasis ?? ""}
                maxLength={200}
              />
            </Field>
          </div>
          <Field
            label="Лицензия на медицинскую деятельность"
            hint="Номер, дата, кем выдана; при необходимости — перечень работ и услуг"
          >
            <Textarea
              name="medicalLicense"
              defaultValue={details.medicalLicense ?? ""}
              maxLength={600}
            />
          </Field>
          <FormMessage error={error} success={success} />
          <Button type="submit" disabled={pending} className="w-fit">
            <Save className="h-4 w-4" />
            Сохранить
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

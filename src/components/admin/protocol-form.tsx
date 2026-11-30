"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import type { ProtocolParameters } from "@/domain/inventory/inventory.schemas";

const phototypes = ["I", "II", "III", "IV", "V", "VI"];

export function ProtocolForm({
  appointmentId,
  isLaser,
  initial,
  readOnly
}: {
  appointmentId: string;
  isLaser: boolean;
  initial: {
    phototype: number | null;
    zones: string | null;
    parameters: ProtocolParameters;
    skinReaction: string | null;
    notes: string | null;
  } | null;
  readOnly: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const phototype = Number(text("phototype"));
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      await apiSend(`/api/admin/appointments/${appointmentId}/protocol`, "PUT", {
        phototype: phototype >= 1 && phototype <= 6 ? phototype : null,
        zones: text("zones"),
        parameters: {
          fluence: text("fluence"),
          pulseMs: text("pulseMs"),
          frequencyHz: text("frequencyHz"),
          spotSize: text("spotSize"),
          flashes: text("flashes"),
          product: text("product"),
          dose: text("dose")
        },
        skinReaction: text("skinReaction"),
        notes: text("notes")
      });
      setSuccess("Протокол сохранён");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  const p = initial?.parameters ?? {};
  return (
    <form onSubmit={submit} className="grid gap-3">
      <fieldset disabled={readOnly} className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Фототип кожи">
            <Select
              name="phototype"
              defaultValue={initial?.phototype ? String(initial.phototype) : ""}
            >
              <option value="">Не указан</option>
              {phototypes.map((label, index) => (
                <option key={label} value={index + 1}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Зоны / области" className="xl:col-span-3">
            <Input name="zones" maxLength={300} defaultValue={initial?.zones ?? ""} />
          </Field>
          {isLaser ? (
            <>
              <Field label="Энергия, Дж/см²">
                <Input name="fluence" maxLength={40} defaultValue={p.fluence ?? ""} />
              </Field>
              <Field label="Импульс, мс">
                <Input name="pulseMs" maxLength={40} defaultValue={p.pulseMs ?? ""} />
              </Field>
              <Field label="Частота, Гц">
                <Input name="frequencyHz" maxLength={40} defaultValue={p.frequencyHz ?? ""} />
              </Field>
              <Field label="Вспышек">
                <Input name="flashes" maxLength={40} defaultValue={p.flashes ?? ""} />
              </Field>
              <Field label="Насадка / пятно">
                <Input name="spotSize" maxLength={40} defaultValue={p.spotSize ?? ""} />
              </Field>
            </>
          ) : (
            <>
              <Field label="Препарат" className="sm:col-span-2">
                <Input name="product" maxLength={120} defaultValue={p.product ?? ""} />
              </Field>
              <Field label="Доза / объём" className="sm:col-span-2">
                <Input name="dose" maxLength={60} defaultValue={p.dose ?? ""} />
              </Field>
            </>
          )}
        </div>
        <Field label="Реакция кожи">
          <Input name="skinReaction" maxLength={500} defaultValue={initial?.skinReaction ?? ""} />
        </Field>
        <Field label="Заметки специалиста">
          <Textarea name="notes" maxLength={2000} defaultValue={initial?.notes ?? ""} />
        </Field>
      </fieldset>
      <FormMessage error={error} success={success} />
      {!readOnly && (
        <Button type="submit" variant="secondary" disabled={pending} className="w-fit">
          <Save className="h-4 w-4" />
          Сохранить протокол
        </Button>
      )}
    </form>
  );
}

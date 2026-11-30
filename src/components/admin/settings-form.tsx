"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bot, Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Settings = {
  clinicName: string;
  legalName: string;
  taxId: string | null;
  address: string;
  phone: string;
  email: string;
  timezone: string;
  mapEmbedUrl: string | null;
  bookingMinLeadMinutes: number;
  bookingMaxHorizonDays: number;
  telegramAdminChatId: string | null;
  telegramNotificationsEnabled: boolean;
  telegramBotTokenConfigured: boolean;
};

type SettingsFormProps = {
  settings: Settings | null;
};

type Field = {
  name: keyof Settings;
  label: string;
  required?: boolean;
  type?: string;
  min?: number;
  fallback?: string | number;
  hint?: string;
  options?: { value: string; label: string }[];
};

/** Часовые пояса России: неверное значение ломает расчёт свободного времени, поэтому только выбор. */
const timezoneOptions = [
  { value: "Europe/Kaliningrad", label: "Калининград (МСК−1)" },
  { value: "Europe/Moscow", label: "Москва (МСК)" },
  { value: "Europe/Samara", label: "Самара (МСК+1)" },
  { value: "Asia/Yekaterinburg", label: "Екатеринбург (МСК+2)" },
  { value: "Asia/Omsk", label: "Омск (МСК+3)" },
  { value: "Asia/Novosibirsk", label: "Новосибирск (МСК+4)" },
  { value: "Asia/Krasnoyarsk", label: "Красноярск (МСК+4)" },
  { value: "Asia/Irkutsk", label: "Иркутск (МСК+5)" },
  { value: "Asia/Chita", label: "Чита (МСК+6)" },
  { value: "Asia/Yakutsk", label: "Якутск (МСК+6)" },
  { value: "Asia/Vladivostok", label: "Владивосток (МСК+7)" },
  { value: "Asia/Magadan", label: "Магадан (МСК+8)" },
  { value: "Asia/Kamchatka", label: "Камчатка (МСК+9)" }
];

const fields: Field[] = [
  { name: "clinicName", label: "Название клиники", required: true },
  { name: "legalName", label: "Юридическое название", required: true },
  { name: "taxId", label: "ИНН" },
  { name: "address", label: "Адрес", required: true },
  { name: "phone", label: "Телефон", required: true },
  { name: "email", label: "Email", required: true, type: "email" },
  {
    name: "timezone",
    label: "Часовой пояс клиники",
    required: true,
    fallback: "Asia/Chita",
    options: timezoneOptions,
    hint: "Все времена в CRM и на сайте показываются в этом поясе."
  },
  { name: "mapEmbedUrl", label: "Ссылка на карту" },
  {
    name: "bookingMinLeadMinutes",
    label: "Запись с сайта не раньше чем за, мин",
    required: true,
    type: "number",
    min: 0,
    fallback: 120,
    hint: "Например, 120 — на ближайшие два часа с сайта не записаться. В CRM ограничения нет."
  },
  {
    name: "bookingMaxHorizonDays",
    label: "Запись с сайта не дальше чем на, дней",
    required: true,
    type: "number",
    min: 1,
    fallback: 45,
    hint: "Насколько вперёд клиент видит свободное время на сайте."
  }
];

function payload(form: FormData) {
  return {
    clinicName: String(form.get("clinicName") ?? ""),
    legalName: String(form.get("legalName") ?? ""),
    taxId: String(form.get("taxId") ?? ""),
    address: String(form.get("address") ?? ""),
    phone: String(form.get("phone") ?? ""),
    email: String(form.get("email") ?? ""),
    timezone: String(form.get("timezone") ?? ""),
    mapEmbedUrl: String(form.get("mapEmbedUrl") ?? ""),
    bookingMinLeadMinutes: Number(form.get("bookingMinLeadMinutes") || 0),
    bookingMaxHorizonDays: Number(form.get("bookingMaxHorizonDays") || 45),
    telegramNotificationsEnabled: form.get("telegramNotificationsEnabled") === "on",
    telegramAdminChatId: String(form.get("telegramAdminChatId") ?? ""),
    telegramBotToken: String(form.get("telegramBotToken") ?? "")
  };
}

export function SettingsForm({ settings }: SettingsFormProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setStatus(null);

    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload(new FormData(event.currentTarget)))
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить настройки");
      setStatus({ text: "Настройки обновлены", ok: true });
      router.refresh();
    } catch (error) {
      setStatus({ text: error instanceof Error ? error.message : "Не удалось сохранить настройки", ok: false });
    } finally {
      setPending(false);
    }
  }

  async function testTelegram() {
    setTesting(true);
    setStatus(null);
    try {
      const response = await fetch("/api/admin/settings/telegram/test", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Не удалось отправить тестовое сообщение");
      setStatus({ text: "Тестовое сообщение отправлено в Telegram", ok: true });
    } catch (error) {
      setStatus({
        text: error instanceof Error ? error.message : "Не удалось отправить тестовое сообщение",
        ok: false
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card className="p-5">
      <form className="grid gap-4" onSubmit={submit}>
        <div className="grid gap-4 md:grid-cols-2">
          {fields.map((field) => {
            const value = settings?.[field.name];
            return (
              <label key={field.name} className="grid content-start gap-1 text-sm">
                <span className="font-medium">
                  {field.label}
                  {field.required && <span className="text-destructive"> *</span>}
                </span>
                {field.options ? (
                  <Select
                    name={field.name}
                    required={field.required}
                    defaultValue={String(value ?? field.fallback ?? "")}
                  >
                    {!field.options.some((option) => option.value === String(value ?? field.fallback)) && (
                      <option value={String(value ?? field.fallback ?? "")}>{String(value ?? field.fallback ?? "")}</option>
                    )}
                    {field.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    name={field.name}
                    type={field.type}
                    min={field.min}
                    required={field.required}
                    defaultValue={(value ?? field.fallback ?? "") as string | number}
                    placeholder={field.label}
                  />
                )}
                {field.hint && <span className="text-xs text-muted-foreground">{field.hint}</span>}
              </label>
            );
          })}
        </div>
        <div className="mt-2 border-t border-border pt-5">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-metal-strong" />
            <h2 className="text-base font-medium">Telegram-уведомления</h2>
          </div>
          <label className="mt-4 flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              name="telegramNotificationsEnabled"
              defaultChecked={settings?.telegramNotificationsEnabled ?? false}
              className="h-4 w-4 accent-[hsl(var(--metal))]"
            />
            <span>Отправлять новые записи администратору</span>
          </label>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Токен бота</span>
              <Input
                name="telegramBotToken"
                type="password"
                autoComplete="new-password"
                placeholder={
                  settings?.telegramBotTokenConfigured
                    ? "Токен сохранён. Оставьте пустым, чтобы не менять"
                    : "Токен от BotFather"
                }
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Chat ID администратора</span>
              <Input
                name="telegramAdminChatId"
                defaultValue={settings?.telegramAdminChatId ?? ""}
                placeholder="Например, 123456789"
              />
            </label>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            <Save className="h-4 w-4" />
            Сохранить настройки
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending || testing || !settings?.telegramBotTokenConfigured}
            onClick={testTelegram}
          >
            <Send className="h-4 w-4" />
            Проверить Telegram
          </Button>
          {status && (
            <p className={cn("text-sm", status.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
              {status.text}
            </p>
          )}
        </div>
      </form>
    </Card>
  );
}

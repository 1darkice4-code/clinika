"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type BotMessagesSettings = {
  botRemindersEnabled: boolean;
  botReviewRequestsEnabled: boolean;
  botCourseInvitesEnabled: boolean;
};

const OPTIONS: { name: keyof BotMessagesSettings; title: string; text: string; example: string }[] =
  [
    {
      name: "botRemindersEnabled",
      title: "Напоминание о визите",
      text: "За день до подтверждённой записи.",
      example:
        "Анна, здравствуйте! Напоминаем о записи в «Сияние» 02.12.2026, 15:00: лазерная эпиляция — подмышки. Если планы изменились, позвоните нам…"
    },
    {
      name: "botReviewRequestsEnabled",
      title: "Просьба об отзыве",
      text: "На следующий день после оказанного визита, не чаще раза в полгода. Нужны ссылки для отзывов ниже.",
      example: "Анна, спасибо, что пришли в «Сияние»! Нам очень поможет ваш отзыв…"
    },
    {
      name: "botCourseInvitesEnabled",
      title: "Приглашение на следующий сеанс",
      text: "Когда по интервалу услуги подошёл срок, а будущей записи нет.",
      example: "Анна, здравствуйте! Подошло время следующего сеанса: лазерная эпиляция — подмышки…"
    }
  ];

export function BotMessagesForm({
  settings,
  connectedBots,
  linkedClients
}: {
  settings: BotMessagesSettings;
  connectedBots: string[];
  linkedClients: number;
}) {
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
      await apiSend("/api/admin/settings/bot-messages", "PATCH", {
        botRemindersEnabled: form.get("botRemindersEnabled") === "on",
        botReviewRequestsEnabled: form.get("botReviewRequestsEnabled") === "on",
        botCourseInvitesEnabled: form.get("botCourseInvitesEnabled") === "on"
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
        <CardTitle>Автосообщения клиентам через бота</CardTitle>
        <CardDescription>
          Бот пишет только тем, кто записался через него или после записи на сайте нажал «Напомнить
          в Telegram / MAX». Сообщения уходят с 11:00 до 20:00 по времени клиники; клиент
          отписывается словом «стоп». Сейчас подключены:{" "}
          {connectedBots.length ? connectedBots.join(", ") : "ботов нет — подключите выше"}.
          Клиентов с чатом бота: {linkedClients}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          {OPTIONS.map((option) => (
            <label
              key={option.name}
              className="flex items-start gap-3 rounded-md border p-3 text-sm"
            >
              <input
                type="checkbox"
                name={option.name}
                defaultChecked={settings[option.name]}
                className="mt-0.5 h-4 w-4"
              />
              <span className="grid gap-1">
                <span className="font-medium">{option.title}</span>
                <span className="text-muted-foreground">{option.text}</span>
                <span className="text-xs italic text-muted-foreground">{option.example}</span>
              </span>
            </label>
          ))}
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

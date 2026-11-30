"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save, Send } from "lucide-react";
import { apiSend, errorMessage } from "@/components/admin/api-client";
import { Field, FormMessage } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export type OwnerReportSettings = {
  ownerReportChatId: string | null;
  ownerDailyReportEnabled: boolean;
  ownerWeeklyReportEnabled: boolean;
};

export function OwnerReportForm({ settings }: { settings: OwnerReportSettings }) {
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
      await apiSend("/api/admin/settings/owner-report", "PATCH", {
        ownerReportChatId: String(form.get("ownerReportChatId") ?? "").trim(),
        ownerDailyReportEnabled: form.get("ownerDailyReportEnabled") === "on",
        ownerWeeklyReportEnabled: form.get("ownerWeeklyReportEnabled") === "on"
      });
      setSuccess("Сохранено");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function sendTest() {
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      await apiSend("/api/admin/settings/owner-report/test", "POST");
      setSuccess("Отчёт отправлен — проверьте Telegram");
    } catch (err) {
      setError(errorMessage(err, "Не удалось отправить"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Отчёт владельцу в Telegram</CardTitle>
        <CardDescription>
          Приходит от бота уведомлений в ваш личный чат — не в чат администратора: в отчёте выручка,
          расходы и прибыль. Чтобы узнать свой Chat ID, напишите боту уведомлений любое сообщение, а
          затем отправьте /start боту @userinfobot — он пришлёт ваш Id.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Chat ID владельца">
            <Input
              name="ownerReportChatId"
              inputMode="numeric"
              defaultValue={settings.ownerReportChatId ?? ""}
              placeholder="123456789"
              className="max-w-xs"
            />
          </Field>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="ownerDailyReportEnabled"
              defaultChecked={settings.ownerDailyReportEnabled}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              <span className="font-medium">Ежедневно в 21:00</span>
              <span className="block text-muted-foreground">
                Визиты, неявки и отмены, выручка по способам оплаты, долги, новые заявки и клиенты,
                записи на завтра, загрузка лазера.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="ownerWeeklyReportEnabled"
              defaultChecked={settings.ownerWeeklyReportEnabled}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              <span className="font-medium">По понедельникам в 9:00</span>
              <span className="block text-muted-foreground">
                Неделя: выручка к прошлой неделе, расходы и прибыль, новые клиенты по каналам,
                абонементы, кого пора позвать на курс.
              </span>
            </span>
          </label>
          <FormMessage error={error} success={success} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending} className="w-fit">
              <Save className="h-4 w-4" />
              Сохранить
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={sendTest}>
              <Send className="h-4 w-4" />
              Отправить тест
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

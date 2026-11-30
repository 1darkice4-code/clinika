"use client";

import { useMemo, useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { whatsappLink } from "@/domain/client/contact-links";

type Recipient = { id: string; name: string; phone: string; lastVisit: string | null };

/**
 * Текст рассылки с подстановкой {имя} и ссылки WhatsApp на каждого получателя.
 * Без массовой отправки: администратор отправляет сам, это безопасно для номера клиники.
 */
export function BroadcastComposer({
  recipients,
  defaultText
}: {
  recipients: Recipient[];
  defaultText: string;
}) {
  const [text, setText] = useState(defaultText);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);

  const rows = useMemo(
    () =>
      recipients.map((recipient) => ({
        ...recipient,
        link: whatsappLink(
          recipient.phone,
          text.replaceAll("{имя}", recipient.name.split(" ")[0] ?? recipient.name)
        )
      })),
    [recipients, text]
  );

  async function copyPhones() {
    await navigator.clipboard.writeText(recipients.map((recipient) => recipient.phone).join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="grid gap-4">
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Текст сообщения</span>
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={1000}
          className="min-h-28"
        />
        <span className="text-xs text-muted-foreground">
          {"{имя}"} заменится на имя клиента. {text.length}/1000 символов.
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Button type="button" variant="secondary" onClick={copyPhones}>
          <Copy className="h-4 w-4" />
          {copied ? "Скопировано" : `Скопировать телефоны (${recipients.length})`}
        </Button>
        <span className="text-muted-foreground">
          Отправлено {sent.size} из {recipients.length}
        </span>
      </div>
      <ul className="grid gap-2">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
          >
            <span>
              <span className="font-medium">{row.name}</span>{" "}
              <span className="text-muted-foreground">{row.phone}</span>
              {row.lastVisit && (
                <span className="text-muted-foreground"> · последний визит {row.lastVisit}</span>
              )}
            </span>
            {row.link ? (
              <a
                href={row.link}
                target="_blank"
                rel="noreferrer"
                onClick={() => setSent((current) => new Set(current).add(row.id))}
                className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 font-medium ${sent.has(row.id) ? "bg-muted text-muted-foreground" : "bg-card hover:bg-muted"}`}
              >
                <MessageCircle className="h-4 w-4" />
                {sent.has(row.id) ? "Открыт" : "WhatsApp"}
              </a>
            ) : (
              <span className="text-xs text-muted-foreground">некорректный номер</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

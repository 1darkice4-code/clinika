"use client";

import { useMemo, useState } from "react";
import { Copy } from "lucide-react";
import { Field } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

/** Конструктор ссылок с UTM-метками: по ним заявки и записи попадают в нужный канал отчёта. */
export function UtmBuilder({
  siteUrl,
  pages,
  channels
}: {
  siteUrl: string;
  pages: { path: string; label: string }[];
  channels: { name: string; key: string }[];
}) {
  const [path, setPath] = useState(pages[0]?.path ?? "/");
  const [source, setSource] = useState(channels[0]?.key ?? "");
  const [medium, setMedium] = useState("cpc");
  const [campaign, setCampaign] = useState("");
  const [content, setContent] = useState("");
  const [copied, setCopied] = useState(false);

  const url = useMemo(() => {
    const params = new URLSearchParams();
    if (source) params.set("utm_source", source);
    if (medium) params.set("utm_medium", medium);
    if (campaign) params.set("utm_campaign", campaign);
    if (content) params.set("utm_content", content);
    const query = params.toString();
    return `${siteUrl}${path}${query ? `?${query}` : ""}`;
  }, [siteUrl, path, source, medium, campaign, content]);

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Field label="Страница">
          <Select value={path} onChange={(event) => setPath(event.target.value)}>
            {pages.map((page) => (
              <option key={page.path} value={page.path}>
                {page.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Канал (utm_source)">
          <Select value={source} onChange={(event) => setSource(event.target.value)}>
            {channels.map((channel) => (
              <option key={`${channel.name}-${channel.key}`} value={channel.key}>
                {channel.name} — {channel.key}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Тип (utm_medium)">
          <Select value={medium} onChange={(event) => setMedium(event.target.value)}>
            <option value="cpc">Реклама (cpc)</option>
            <option value="social">Пост в соцсетях</option>
            <option value="messenger">Мессенджер</option>
            <option value="qr">QR-код / листовка</option>
            <option value="partner">Партнёр</option>
          </Select>
        </Field>
        <Field label="Кампания">
          <Input
            value={campaign}
            onChange={(event) => setCampaign(event.target.value.replace(/\s+/g, "_"))}
            placeholder="zima_laser"
          />
        </Field>
        <Field label="Объявление">
          <Input
            value={content}
            onChange={(event) => setContent(event.target.value.replace(/\s+/g, "_"))}
            placeholder="banner_1"
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md bg-muted px-3 py-2 text-xs">
          {url}
        </code>
        <Button type="button" variant="secondary" onClick={copy}>
          <Copy className="h-4 w-4" />
          {copied ? "Скопировано" : "Копировать"}
        </Button>
      </div>
    </div>
  );
}

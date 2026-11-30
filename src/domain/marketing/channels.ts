import type { AppointmentStatus } from "@prisma/client/index";

export type ChannelDef = { id: string; name: string; sourceKeys: readonly string[] };

export function normalizeSourceKey(value: string): string {
  return value.trim().toLowerCase();
}

function hostOf(source: string): string | null {
  if (!source.includes(".")) return null;
  return source
    .replace(/^https?:\/\//, "")
    .split("/")[0]!
    .replace(/^www\./, "");
}

/**
 * Канал по значению источника: точное совпадение ключа (utm_source или ключ,
 * выбранный администратором), а для хостов реферера — совпадение домена или поддомена.
 */
export function matchChannel(
  source: string | null | undefined,
  channels: readonly ChannelDef[]
): ChannelDef | null {
  if (!source) return null;
  const normalized = normalizeSourceKey(source);
  const exact = channels.find((channel) =>
    channel.sourceKeys.some((key) => normalizeSourceKey(key) === normalized)
  );
  if (exact) return exact;
  const host = hostOf(normalized);
  if (!host) return null;
  return (
    channels.find((channel) =>
      channel.sourceKeys.some((key) => {
        const keyHost = hostOf(normalizeSourceKey(key)) ?? normalizeSourceKey(key);
        return host === keyHost || host.endsWith(`.${keyHost}`);
      })
    ) ?? null
  );
}

export type ChannelStats = {
  channelId: string | null;
  name: string;
  leads: number;
  appointments: number;
  completedVisits: number;
  newClients: number;
  revenue: number;
  spend: number;
  /** Стоимость нового клиента. */
  cac: number | null;
  costPerLead: number | null;
  /** (выручка − расход) / расход. */
  romi: number | null;
};

const OTHER_KEY = "__other__";

export function buildChannelReport(input: {
  channels: readonly ChannelDef[];
  leads: readonly { source: string | null }[];
  appointments: readonly { source: string | null; status: AppointmentStatus }[];
  newClients: readonly { source: string | null }[];
  revenue: readonly { source: string | null; amount: number }[];
  spend: readonly { channelId: string | null; amount: number }[];
}): { rows: ChannelStats[]; unmatchedSources: { source: string; count: number }[] } {
  const stats = new Map<string, ChannelStats>();
  const empty = (channelId: string | null, name: string): ChannelStats => ({
    channelId,
    name,
    leads: 0,
    appointments: 0,
    completedVisits: 0,
    newClients: 0,
    revenue: 0,
    spend: 0,
    cac: null,
    costPerLead: null,
    romi: null
  });
  for (const channel of input.channels) stats.set(channel.id, empty(channel.id, channel.name));
  stats.set(OTHER_KEY, empty(null, "Без канала"));
  const unmatched = new Map<string, number>();

  const bucket = (source: string | null) => {
    const channel = matchChannel(source, input.channels);
    if (!channel) {
      const key = source ? normalizeSourceKey(source) : "не указан";
      unmatched.set(key, (unmatched.get(key) ?? 0) + 1);
      return stats.get(OTHER_KEY)!;
    }
    return stats.get(channel.id)!;
  };

  for (const lead of input.leads) bucket(lead.source).leads += 1;
  for (const appointment of input.appointments) {
    const row = bucket(appointment.source);
    row.appointments += 1;
    if (appointment.status === "COMPLETED") row.completedVisits += 1;
  }
  for (const client of input.newClients) bucket(client.source).newClients += 1;
  for (const item of input.revenue) {
    const channel = matchChannel(item.source, input.channels);
    stats.get(channel ? channel.id : OTHER_KEY)!.revenue += item.amount;
  }
  for (const item of input.spend) {
    const row = item.channelId ? stats.get(item.channelId) : stats.get(OTHER_KEY);
    if (row) row.spend += item.amount;
  }

  const rows = [...stats.values()].map((row) => ({
    ...row,
    cac: row.spend > 0 && row.newClients > 0 ? Math.round(row.spend / row.newClients) : null,
    costPerLead: row.spend > 0 && row.leads > 0 ? Math.round(row.spend / row.leads) : null,
    romi: row.spend > 0 ? (row.revenue - row.spend) / row.spend : null
  }));

  return {
    rows: rows.filter(
      (row) =>
        row.channelId !== null ||
        row.leads + row.appointments + row.newClients + row.revenue + row.spend > 0
    ),
    unmatchedSources: [...unmatched.entries()]
      .map(([source, count]) => ({ source, count }))
      .sort((a, b) => b.count - a.count)
  };
}

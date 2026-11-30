import { describe, expect, it } from "vitest";
import { buildChannelReport, matchChannel } from "@/domain/marketing/channels";

const channels = [
  { id: "direct", name: "Яндекс Директ", sourceKeys: ["yandex", "yandex_direct"] },
  { id: "search", name: "Яндекс поиск", sourceKeys: ["yandex.ru"] },
  { id: "vk", name: "ВКонтакте", sourceKeys: ["vk", "vk.com"] }
];

describe("channel matching", () => {
  it("matches exact keys and referrer hosts including subdomains", () => {
    expect(matchChannel("Yandex", channels)?.id).toBe("direct");
    expect(matchChannel("yandex.ru", channels)?.id).toBe("search");
    expect(matchChannel("www.yandex.ru", channels)?.id).toBe("search");
    expect(matchChannel("m.vk.com", channels)?.id).toBe("vk");
    expect(matchChannel("google.com", channels)).toBeNull();
    expect(matchChannel(null, channels)).toBeNull();
  });
});

describe("channel report", () => {
  it("computes leads, clients, revenue, CAC and ROMI per channel", () => {
    const { rows, unmatchedSources } = buildChannelReport({
      channels,
      leads: [{ source: "yandex" }, { source: "yandex" }, { source: "google.com" }],
      appointments: [
        { source: "yandex", status: "COMPLETED" },
        { source: "yandex", status: "CONFIRMED" }
      ],
      newClients: [{ source: "yandex" }, { source: "yandex" }],
      revenue: [{ source: "yandex", amount: 9000 }],
      spend: [{ channelId: "direct", amount: 6000 }]
    });
    const direct = rows.find((row) => row.channelId === "direct")!;
    expect(direct).toMatchObject({
      leads: 2,
      appointments: 2,
      completedVisits: 1,
      newClients: 2,
      revenue: 9000,
      spend: 6000,
      cac: 3000,
      costPerLead: 3000,
      romi: 0.5
    });
    expect(rows.find((row) => row.channelId === null)).toMatchObject({ leads: 1 });
    expect(unmatchedSources).toEqual([{ source: "google.com", count: 1 }]);
  });
});

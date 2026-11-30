import { describe, expect, it } from "vitest";
import { dueCourseVisits, lapsedClients, upcomingBirthdays } from "@/domain/retention/retention";

const day = (iso: string) => new Date(`${iso}T03:00:00Z`);

describe("course reminders", () => {
  const completed = [
    {
      clientId: "a",
      serviceId: "legs",
      serviceName: "Ноги",
      startsAtUtc: day("2026-10-01"),
      repeatIntervalDays: 42
    },
    {
      clientId: "a",
      serviceId: "legs",
      serviceName: "Ноги",
      startsAtUtc: day("2026-08-20"),
      repeatIntervalDays: 42
    },
    {
      clientId: "b",
      serviceId: "legs",
      serviceName: "Ноги",
      startsAtUtc: day("2026-10-20"),
      repeatIntervalDays: 42
    },
    {
      clientId: "c",
      serviceId: "legs",
      serviceName: "Ноги",
      startsAtUtc: day("2026-01-01"),
      repeatIntervalDays: 42
    },
    {
      clientId: "d",
      serviceId: "consult",
      serviceName: "Приём",
      startsAtUtc: day("2026-10-01"),
      repeatIntervalDays: null
    }
  ];

  it("uses the latest visit, skips scheduled clients, stale and non-course services", () => {
    const result = dueCourseVisits({
      completed,
      scheduled: [{ clientId: "b", serviceId: "legs" }],
      now: day("2026-11-14")
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ clientId: "a", daysOverdue: 2 });
    expect(result[0]!.dueAt.toISOString().slice(0, 10)).toBe("2026-11-12");
  });

  it("includes visits that become due within the horizon", () => {
    const result = dueCourseVisits({
      completed,
      scheduled: [],
      now: day("2026-11-25"),
      horizonDays: 7
    });
    expect(result.map((item) => item.clientId)).toEqual(["a", "b"]);
  });
});

describe("birthdays", () => {
  it("finds upcoming birthdays across the year end and handles 29 February", () => {
    const clients = [
      { id: "x", birthDate: new Date("1990-12-31T00:00:00Z") },
      { id: "y", birthDate: new Date("1992-01-03T00:00:00Z") },
      { id: "z", birthDate: new Date("2000-02-29T00:00:00Z") },
      { id: "n", birthDate: null }
    ];
    expect(upcomingBirthdays(clients, "2026-12-30", 7)).toEqual([
      { clientId: "x", dateKey: "2026-12-31", daysUntil: 1, age: 36 },
      { clientId: "y", dateKey: "2027-01-03", daysUntil: 4, age: 35 }
    ]);
    expect(upcomingBirthdays(clients, "2027-02-27", 3)).toEqual([
      { clientId: "z", dateKey: "2027-02-28", daysUntil: 1, age: 27 }
    ]);
  });
});

describe("lapsed clients", () => {
  it("lists clients without visits for a long time and without bookings", () => {
    const result = lapsedClients({
      lastVisits: [
        { clientId: "old", lastVisitAt: day("2026-06-01") },
        { clientId: "recent", lastVisitAt: day("2026-11-01") },
        { clientId: "booked", lastVisitAt: day("2026-05-01") }
      ],
      scheduledClientIds: new Set(["booked"]),
      now: day("2026-12-01"),
      afterDays: 90
    });
    expect(result).toEqual([{ clientId: "old", lastVisitAt: day("2026-06-01"), daysSince: 183 }]);
  });
});

import { describe, expect, it } from "vitest";
import {
  appointmentFilterWhere,
  clientTextSearch,
  leadFilterWhere,
  periodWhere
} from "@/domain/crm/list-filters";
import { newEventLink } from "@/components/admin/week-calendar";
import { dateKeyParam, firstParam, oneOf, pageParam } from "@/lib/search-params";

const TZ = "Asia/Chita";

describe("list filter params", () => {
  it("takes the first value of repeated params and validates shapes", () => {
    expect(firstParam(["a", "b"])).toBe("a");
    expect(firstParam(undefined)).toBe("");
    expect(dateKeyParam("2026-12-01")).toBe("2026-12-01");
    expect(dateKeyParam("01.12.2026")).toBe("");
    expect(oneOf("COMPLETED", ["COMPLETED", "NO_SHOW"] as const)).toBe("COMPLETED");
    expect(oneOf("DROP TABLE", ["COMPLETED"] as const)).toBe("");
    expect(pageParam("3")).toBe(3);
    expect(pageParam("-1")).toBe(1);
  });
});

describe("list filter queries", () => {
  it("searches clients by name, email and phone in any format", () => {
    const where = clientTextSearch("8 914 123-45-67");
    expect(where?.OR).toContainEqual({ normalizedPhone: { contains: "+79141234567" } });
    expect(clientTextSearch("  ")).toBeUndefined();
  });

  it("turns a clinic-date period into UTC bounds, inclusive of the last day", () => {
    const period = periodWhere("2026-12-01", "2026-12-01", TZ);
    expect(period?.gte?.toISOString()).toBe("2026-11-30T15:00:00.000Z");
    expect(period?.lt?.toISOString()).toBe("2026-12-01T15:00:00.000Z");
    expect(periodWhere("", "", TZ)).toBeUndefined();
  });

  it("builds appointment and lead filters", () => {
    const appointments = appointmentFilterWhere(
      { q: "", status: "cancelled", from: "", to: "", specialistId: "s1", serviceId: "" },
      TZ
    );
    expect(appointments.status).toEqual({ in: ["CANCELLED_BY_CLIENT", "CANCELLED_BY_CLINIC"] });
    expect(appointments.specialistId).toBe("s1");
    expect(appointments.serviceId).toBeUndefined();

    const leads = leadFilterWhere(
      { q: "L-AB", status: "NEW", source: "telegram_bot", from: "2026-12-01", to: "" },
      TZ
    );
    expect(leads.status).toBe("NEW");
    expect(leads.source).toBe("telegram_bot");
    expect(leads.OR).toContainEqual({ publicNumber: { contains: "L-AB", mode: "insensitive" } });
    expect(leads.createdAt).toEqual({ gte: new Date("2026-11-30T15:00:00.000Z") });
  });
});

describe("calendar click-to-book link", () => {
  it("adds date and time to the new appointment address", () => {
    expect(newEventLink("/admin/appointments/new", "2026-12-02", 14 * 60 + 30)).toBe(
      "/admin/appointments/new?date=2026-12-02&time=14:30"
    );
    expect(newEventLink("/admin/appointments/new?specialistId=s1", "2026-12-02", 9 * 60)).toBe(
      "/admin/appointments/new?specialistId=s1&date=2026-12-02&time=09:00"
    );
  });
});

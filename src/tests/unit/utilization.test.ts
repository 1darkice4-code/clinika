import { describe, expect, it } from "vitest";
import {
  bookedMinutes,
  isoWeekday,
  scheduledMinutes,
  utilization
} from "@/domain/analytics/utilization";
import { movementDelta, parseProtocolParameters } from "@/domain/inventory/inventory.schemas";

describe("utilization", () => {
  it("counts weekday working minutes minus breaks", () => {
    expect(isoWeekday("2026-11-30")).toBe(1);
    expect(isoWeekday("2026-12-06")).toBe(7);
    const schedules = [
      {
        weekday: 1,
        startsAtLocalTime: "10:00",
        endsAtLocalTime: "20:00",
        breaks: [{ startsAtLocalTime: "14:00", endsAtLocalTime: "15:00" }]
      },
      { weekday: 2, startsAtLocalTime: "10:00", endsAtLocalTime: "20:00" }
    ];
    expect(scheduledMinutes(schedules, ["2026-11-30", "2026-12-01", "2026-12-06"])).toBe(540 + 600);
  });

  it("clips bookings to the window and caps utilization at 100%", () => {
    const from = new Date("2026-12-01T01:00:00Z");
    const to = new Date("2026-12-01T05:00:00Z");
    const booked = bookedMinutes(
      [
        {
          startsAtUtc: new Date("2026-12-01T00:30:00Z"),
          endsAtUtc: new Date("2026-12-01T01:30:00Z")
        },
        {
          startsAtUtc: new Date("2026-12-01T02:00:00Z"),
          endsAtUtc: new Date("2026-12-01T02:45:00Z")
        }
      ],
      from,
      to
    );
    expect(booked).toBe(75);
    expect(utilization(75, 300)).toBe(0.25);
    expect(utilization(500, 300)).toBe(1);
    expect(utilization(10, 0)).toBeNull();
  });
});

describe("inventory helpers", () => {
  it("signs stock movements by reason", () => {
    expect(movementDelta("PURCHASE", 10)).toBe(10);
    expect(movementDelta("PROCEDURE", 3)).toBe(-3);
    expect(movementDelta("WRITE_OFF", 2)).toBe(-2);
    expect(movementDelta("CORRECTION", -4)).toBe(-4);
  });

  it("parses stored protocol parameters defensively", () => {
    expect(parseProtocolParameters({ fluence: "18", pulseMs: "30" })).toEqual({
      fluence: "18",
      pulseMs: "30"
    });
    expect(parseProtocolParameters("garbage")).toEqual({});
    expect(parseProtocolParameters(null)).toEqual({});
  });
});

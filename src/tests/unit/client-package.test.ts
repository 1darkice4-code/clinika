import { describe, expect, it } from "vitest";
import {
  defaultPackageExpiry,
  packageRemaining,
  packageState,
  sessionValue,
  suggestedPackagePrice
} from "@/domain/package/client-package";

const now = new Date("2026-12-01T00:00:00Z");

describe("client packages", () => {
  it("tracks remaining sessions and state", () => {
    expect(packageRemaining(6, 2)).toBe(4);
    expect(packageRemaining(6, 9)).toBe(0);
    const base = {
      status: "ACTIVE" as const,
      totalSessions: 6,
      usedSessions: 2,
      expiresAt: null,
      now
    };
    expect(packageState(base)).toBe("ACTIVE");
    expect(packageState({ ...base, usedSessions: 6 })).toBe("USED_UP");
    expect(packageState({ ...base, expiresAt: new Date("2026-11-01T00:00:00Z") })).toBe("EXPIRED");
    expect(packageState({ ...base, status: "CANCELLED" })).toBe("CANCELLED");
  });

  it("values a session and suggests course prices from the laser price list", () => {
    expect(sessionValue(8000, 6)).toBe(1333);
    expect(
      suggestedPackagePrice({ serviceSlug: "laser-underarms", sessions: 6, singlePrice: 1490 })
    ).toBe(8000);
    expect(
      suggestedPackagePrice({ serviceSlug: "laser-underarms", sessions: 3, singlePrice: 1490 })
    ).toBe(4470);
    expect(
      suggestedPackagePrice({ serviceSlug: "botulinum", sessions: 2, singlePrice: 15000 })
    ).toBe(30000);
    expect(
      suggestedPackagePrice({ serviceSlug: "botulinum", sessions: 2, singlePrice: null })
    ).toBeNull();
  });

  it("expires two months per session within 6–24 months", () => {
    expect(defaultPackageExpiry(now, 1).toISOString().slice(0, 10)).toBe("2027-06-01");
    expect(defaultPackageExpiry(now, 6).toISOString().slice(0, 10)).toBe("2027-12-01");
    expect(defaultPackageExpiry(now, 20).toISOString().slice(0, 10)).toBe("2028-12-01");
  });
});

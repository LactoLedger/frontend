import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { periodRange, periodText } from "./periodPresets";
import type { PeriodId } from "./periodPresets";

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);

describe("aggregate period presets (REQ-FUNC-AUTH.4)", () => {
  it("This month sends no from or to (the backend default is the current UTC month)", () => {
    expect(periodRange("this-month", at("2026-11-15"))).toEqual({});
  });

  it("Last month, including the January rollover and a leap February", () => {
    expect(periodRange("last-month", at("2026-11-15"))).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(periodRange("last-month", at("2026-01-10"))).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(periodRange("last-month", at("2024-03-01"))).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(periodRange("last-month", at("2025-03-01"))).toEqual({ from: "2025-02-01", to: "2025-02-28" });
  });

  it("Last 3 months include this month, across the year boundary", () => {
    expect(periodRange("last-3-months", at("2026-12-20"))).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(periodRange("last-3-months", at("2026-01-05"))).toEqual({ from: "2025-11-01", to: "2026-01-31" });
    expect(periodRange("last-3-months", at("2024-04-30"))).toEqual({ from: "2024-02-01", to: "2024-04-30" });
  });

  it("uses UTC days, not local time (23:59 UTC on the 31st is still that month)", () => {
    expect(periodRange("last-month", new Date("2026-03-31T23:59:59Z"))).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodRange("last-month", new Date("2026-04-01T00:00:00Z"))).toEqual({ from: "2026-03-01", to: "2026-03-31" });
  });

  it("any date gives valid yyyy-MM-dd days, from <= to, within 366 days", () => {
    const ids: PeriodId[] = ["last-month", "last-3-months"];
    fc.assert(
      fc.property(
        fc.date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2100-12-31T00:00:00Z"), noInvalidDate: true }),
        fc.constantFrom(...ids),
        (now, id) => {
          const { from, to } = periodRange(id, now);
          expect(from).toMatch(DAY);
          expect(to).toMatch(DAY);
          expect(time(from as string)).toBeLessThanOrEqual(time(to as string));
          expect((time(to as string) - time(from as string)) / 86_400_000 + 1).toBeLessThanOrEqual(366);
        },
      ),
    );
  });

  it("shows the resolved period with fixed month names", () => {
    expect(periodText({ from: "2026-11-01", to: "2026-11-30" })).toBe("1 Nov 2026 to 30 Nov 2026 (UTC days)");
    expect(periodText({ from: "2025-12-01", to: "2026-02-28" })).toBe("1 Dec 2025 to 28 Feb 2026 (UTC days)");
    expect(periodText({ from: "bad", to: "2026-11-30" })).toBe("bad to 30 Nov 2026 (UTC days)");
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatPortalTime, toUtcIso } from "./portalDateTime";

const zoneLess = fc
  .tuple(
    fc.integer({ min: 2000, max: 2099 }),
    fc.integer({ min: 1, max: 12 }),
    fc.integer({ min: 1, max: 28 }),
    fc.integer({ min: 0, max: 23 }),
    fc.integer({ min: 0, max: 59 }),
    fc.integer({ min: 0, max: 59 }),
  )
  .map(([y, mo, d, h, mi, s]) => {
    const two = (n: number) => String(n).padStart(2, "0");
    return `${y}-${two(mo)}-${two(d)}T${two(h)}:${two(mi)}:${two(s)}`;
  });

describe("toUtcIso (REQ-FUNC-PORTAL.2)", () => {
  it("appends exactly one Z to a zone-less value", () => {
    fc.assert(
      fc.property(zoneLess, (raw) => {
        expect(toUtcIso(raw)).toBe(`${raw}Z`);
      }),
    );
  });

  it("leaves a zoned value unchanged", () => {
    for (const raw of ["2026-07-30T06:52:12Z", "2026-07-30T06:52:12+05:30", "2026-07-30T06:52:12-01:00"]) {
      expect(toUtcIso(raw)).toBe(raw);
    }
  });

  it("is idempotent and never throws", () => {
    fc.assert(
      fc.property(fc.oneof(zoneLess, fc.string()), (raw) => {
        expect(toUtcIso(toUtcIso(raw))).toBe(toUtcIso(raw));
      }),
    );
  });

  it("returns anything else unchanged", () => {
    for (const raw of ["", "yesterday", "2026-07-30"]) expect(toUtcIso(raw)).toBe(raw);
  });
});

describe("formatPortalTime (REQ-FUNC-PORTAL.2)", () => {
  it("is empty for null, undefined and empty text", () => {
    for (const raw of [null, undefined, ""]) expect(formatPortalTime(raw)).toBe("");
  });

  it("treats a zone-less value as UTC: same text as the same instant with Z", () => {
    expect(formatPortalTime("2026-07-30T06:52:12")).toBe(formatPortalTime("2026-07-30T06:52:12Z"));
    expect(new Date(toUtcIso("2026-07-30T06:52:12")).getTime()).toBe(Date.UTC(2026, 6, 30, 6, 52, 12));
  });

  it("returns an invalid date as received", () => {
    expect(formatPortalTime("not a date")).toBe("not a date");
  });
});

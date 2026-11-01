import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { scaleBars } from "./barScale";

describe("aggregate barScale (REQ-FUNC-AUTH.4)", () => {
  it("scales relative to the largest value", () => {
    const { fractions, present, hasData } = scaleBars([50, 100, "25", 0]);
    expect(fractions).toEqual([0.5, 1, 0.25, 0]);
    expect(present).toEqual([true, true, true, true]);
    expect(hasData).toBe(true);
  });

  it("null, negative and non-numeric values are not present", () => {
    const { fractions, present } = scaleBars([null, -5, "abc", Number.NaN, Number.POSITIVE_INFINITY, 10]);
    expect(present).toEqual([false, false, false, false, false, true]);
    expect(fractions).toEqual([0, 0, 0, 0, 0, 1]);
  });

  it("all zero, empty or all-missing input has no data", () => {
    expect(scaleBars([0, 0, "0.00"]).hasData).toBe(false);
    expect(scaleBars([]).hasData).toBe(false);
    expect(scaleBars([null, null]).fractions).toEqual([0, 0]);
  });

  it("fractions stay in [0, 1], are never NaN, and the largest is 1", () => {
    const raw = fc.oneof(
      fc.nat({ max: 1_000_000 }),
      fc.constant(null),
      fc.double({ noNaN: false }),
      fc.string(),
      fc.integer({ min: 0, max: 99999 }).map((n) => `${n}.5`),
    );
    fc.assert(
      fc.property(fc.array(raw, { maxLength: 30 }), (values) => {
        const { fractions, present, hasData } = scaleBars(values);
        expect(fractions).toHaveLength(values.length);
        for (const f of fractions) {
          expect(Number.isNaN(f)).toBe(false);
          expect(f).toBeGreaterThanOrEqual(0);
          expect(f).toBeLessThanOrEqual(1);
        }
        if (hasData) expect(Math.max(...fractions)).toBe(1);
        else expect(fractions.every((f) => f === 0)).toBe(true);
        expect(present).toHaveLength(values.length);
      }),
    );
  });
});

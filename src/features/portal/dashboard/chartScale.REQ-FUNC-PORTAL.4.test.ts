import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { scaleGroup, scaleSeries } from "./chartScale";

const raw = fc.oneof(
  fc.integer({ min: 0, max: 1_000_000 }),
  fc.integer({ min: 0, max: 1_000_000 }).map((n) => `${n}.50`),
  fc.constant(null),
  fc.constantFrom("", "abc"),
);

describe("chartScale (REQ-FUNC-PORTAL.4)", () => {
  it("keeps fractions in [0, 1] and never gives NaN", () => {
    fc.assert(
      fc.property(fc.array(raw, { maxLength: 30 }), (values) => {
        const { fractions } = scaleSeries(values);
        expect(fractions).toHaveLength(values.length);
        for (const f of fractions) {
          expect(Number.isNaN(f)).toBe(false);
          expect(f).toBeGreaterThanOrEqual(0);
          expect(f).toBeLessThanOrEqual(1);
        }
      }),
    );
  });

  it("maps the maximum to 1 and preserves order", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 1, maxLength: 20 }), (values) => {
        const { fractions, hasData } = scaleSeries(values);
        if (!hasData) return;
        expect(Math.max(...fractions)).toBe(1);
        values.forEach((a, i) =>
          values.forEach((b, j) => {
            if (a <= b) expect(fractions[i]).toBeLessThanOrEqual(fractions[j]);
          }),
        );
      }),
    );
  });

  it("gives the same fraction for the number and string forms", () => {
    expect(scaleSeries([12.5, 25]).fractions).toEqual(scaleSeries(["12.50", "25.00"]).fractions);
  });

  it("treats null, empty and non-numeric as 0 and not present", () => {
    const { fractions, present } = scaleSeries([null, "", "abc", -3, 10]);
    expect(fractions).toEqual([0, 0, 0, 0, 1]);
    expect(present).toEqual([false, false, false, false, true]);
  });

  it("reports hasData false when everything is zero or null", () => {
    expect(scaleSeries([0, 0, null]).hasData).toBe(false);
    expect(scaleSeries([]).hasData).toBe(false);
    expect(scaleGroup([[0], [null]]).hasData).toBe(false);
  });

  it("a group shares one scale", () => {
    const { fractions } = scaleGroup([[10, 20], [40, 5], [null, 0]]);
    expect(fractions).toEqual([[0.25, 0.5], [1, 0.125], [0, 0]]);
  });
});

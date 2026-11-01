import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { toScale2Text } from "./decimalText";

describe("aggregate decimalText (REQ-FUNC-AUTH.4)", () => {
  it("pads numbers and strings to two places with text operations", () => {
    expect(toScale2Text(0)).toBe("0.00");
    expect(toScale2Text(43.5)).toBe("43.50");
    expect(toScale2Text(1250)).toBe("1250.00");
    expect(toScale2Text("4.1")).toBe("4.10");
    expect(toScale2Text("4.10")).toBe("4.10");
    expect(toScale2Text(4461.5)).toBe("4461.50");
  });

  it("null gives empty text and unexpected text is unchanged", () => {
    expect(toScale2Text(null)).toBe("");
    expect(toScale2Text("n/a")).toBe("n/a");
    expect(toScale2Text("4.123")).toBe("4.123");
    expect(toScale2Text("-1")).toBe("-1");
  });

  it("any non-negative integer or one-decimal number gives text like 12.34", () => {
    fc.assert(
      fc.property(fc.nat({ max: 10_000_000 }), (n) => {
        expect(toScale2Text(n)).toMatch(/^\d+\.\d{2}$/);
        expect(toScale2Text(n / 10)).toMatch(/^\d+\.\d{2}$/);
      }),
    );
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { toScale2Text } from "./decimalText";

const whole = fc.integer({ min: 0, max: 99_999_999 }).map(String);
const upToTwo = fc
  .tuple(whole, fc.array(fc.constantFrom(..."0123456789"), { minLength: 0, maxLength: 2 }))
  .map(([w, d]) => (d.length === 0 ? w : `${w}.${d.join("")}`));
const threePlus = fc
  .tuple(whole, fc.array(fc.constantFrom(..."0123456789"), { minLength: 3, maxLength: 6 }))
  .map(([w, d]) => `${w}.${d.join("")}`);

describe("toScale2Text (REQ-FUNC-PORTAL.4)", () => {
  it("gives exactly two decimals and the same digits (only zeros are appended)", () => {
    fc.assert(
      fc.property(upToTwo, (text) => {
        const out = toScale2Text(text);
        expect(out).toMatch(/^\d+\.\d{2}$/);
        expect(out.startsWith(text)).toBe(true);
        expect(out.slice(text.length)).toMatch(/^[.0]*$/);
      }),
    );
  });

  it("passes three or more decimals through unchanged", () => {
    fc.assert(
      fc.property(threePlus, (text) => {
        expect(toScale2Text(text)).toBe(text);
      }),
    );
  });

  it("is idempotent and never throws", () => {
    fc.assert(
      fc.property(fc.oneof(upToTwo, threePlus, fc.string()), (text) => {
        expect(toScale2Text(toScale2Text(text))).toBe(toScale2Text(text));
      }),
    );
    fc.assert(fc.property(fc.double(), (n) => typeof toScale2Text(n) === "string"));
  });

  it("gives the same text for the number and string forms", () => {
    expect(toScale2Text(12.5)).toBe("12.50");
    expect(toScale2Text("12.50")).toBe("12.50");
    expect(toScale2Text(1250)).toBe("1250.00");
    expect(toScale2Text(0)).toBe("0.00");
    expect(toScale2Text("0")).toBe("0.00");
    expect(toScale2Text(null)).toBe("");
  });

  it("returns exponents, empty and non-numeric text unchanged", () => {
    for (const text of ["1e+21", "", "abc", "-5"]) expect(toScale2Text(text)).toBe(text);
  });
});

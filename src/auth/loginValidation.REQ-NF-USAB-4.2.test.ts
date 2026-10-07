import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validatePassword, validateUsername } from "./loginValidation";

const hasWhitespace = (s: string) => [...s].some((c) => /\s/u.test(c));
const byteLength = (s: string) => new TextEncoder().encode(s).length;

const interestingChars = fc.constantFrom(
  "a",
  "Z",
  "1",
  " ",
  "\t",
  "\n",
  " ",
  "　",
  "é",
  "€",
  "😀",
);
const usernames = fc.oneof(
  fc.string({ unit: "binary", maxLength: 60 }),
  fc.string({ unit: interestingChars, maxLength: 60 }),
  fc.string({ unit: "grapheme-ascii", minLength: 45, maxLength: 55 }),
);

describe("loginValidation (REQ-NF-USAB-4.2)", () => {
  it("accepts a username iff it is 1-50 code points with no whitespace", () => {
    fc.assert(
      fc.property(usernames, (s) => {
        const length = [...s].length;
        const expected = length >= 1 && length <= 50 && !hasWhitespace(s);
        expect(validateUsername(s) === null).toBe(expected);
      }),
      { numRuns: 500 },
    );
  });

  it("counts a username by code points, not UTF-16 units", () => {
    expect(validateUsername("😀".repeat(50))).toBeNull();
    expect(validateUsername("😀".repeat(51))).not.toBeNull();
  });

  it("accepts a password of exactly 72 UTF-8 bytes and rejects 73 (multi-byte)", () => {
    const at72 = "é".repeat(36);
    expect(byteLength(at72)).toBe(72);
    expect(validatePassword(at72)).toBeNull();
    expect(validatePassword(at72 + "a")).not.toBeNull();
    expect(validatePassword("€".repeat(24))).toBeNull(); // 72 bytes
    expect(validatePassword("€".repeat(24) + "a")).not.toBeNull(); // 73 bytes
  });

  it("accepts a password iff it is non-blank and at most 72 bytes", () => {
    fc.assert(
      fc.property(fc.string({ unit: interestingChars, maxLength: 80 }), (s) => {
        const expected = s.trim() !== "" && byteLength(s) <= 72;
        expect(validatePassword(s) === null).toBe(expected);
      }),
      { numRuns: 500 },
    );
  });

  it("rejects blank passwords", () => {
    for (const blank of ["", " ", "   ", "\t\n", "　"]) {
      expect(validatePassword(blank)).not.toBeNull();
    }
  });
});

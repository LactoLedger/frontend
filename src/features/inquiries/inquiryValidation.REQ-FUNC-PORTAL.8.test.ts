import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validateReply } from "./inquiryValidation";

describe("reply validation (REQ-FUNC-PORTAL.8)", () => {
  it("accepts a reply iff it is not blank, with no maximum length", () => {
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom("a", " ", "\n", "\t", "é", "😀"), maxLength: 400 }), (value) => {
        expect(validateReply(value) === null).toBe(value.trim() !== "");
      }),
      { numRuns: 300 },
    );
    expect(validateReply("x".repeat(10_000))).toBeNull();
    expect(validateReply("   \n ")).toBe("Write a reply first.");
    expect(validateReply("")).toBe("Write a reply first.");
  });
});

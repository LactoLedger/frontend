import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { toInquiryBody, validateInquiryText } from "./inquiryTextValidation";

describe("validateInquiryText (REQ-FUNC-PORTAL.6)", () => {
  it("rejects whitespace-only text", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(" ", "\n", "\t")), (chars) => {
        expect(validateInquiryText(chars.join(""))).toBe("Write your question first.");
      }),
    );
  });

  it("accepts 1000 characters and rejects 1001 after trimming", () => {
    expect(validateInquiryText(`  ${"a".repeat(1000)}  `)).toBeNull();
    expect(validateInquiryText("a".repeat(1001))).toBe("Please keep your Inquiry to 1000 characters or fewer.");
  });

  it("the body has exactly one key and the trimmed text", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const body = toInquiryBody(text);
        expect(Object.keys(body)).toEqual(["inquiryText"]);
        expect(body.inquiryText).toBe(text.trim());
      }),
    );
  });
});

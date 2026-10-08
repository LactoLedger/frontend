import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  validateAccountHolderName,
  validateAccountNumber,
  validateBankName,
} from "./bankValidation";
import {
  validateContactDetails,
  validateMobileNumber,
  validatePhoneType,
} from "./farmerValidation";

const unit = fc.constantFrom("a", "7", " ", "\t", "é", "€", "😀", "+");
const text = (max: number) => fc.string({ unit, maxLength: max });
const bytes = (value: string) => new TextEncoder().encode(value).length;

describe("Farmer validation (REQ-FUNC-FARMCC.1, FARMCC.7)", () => {
  it("accepts a mobile number iff it is 1 to 20 characters after trimming (no format rule)", () => {
    fc.assert(
      fc.property(text(30), (value) => {
        const trimmed = value.trim();
        const expected = trimmed.length >= 1 && trimmed.length <= 20;
        expect(validateMobileNumber(value) === null).toBe(expected);
      }),
      { numRuns: 500 },
    );
  });

  it("handles the 20/21 boundary and whitespace-only values", () => {
    expect(validateMobileNumber("1".repeat(20))).toBeNull();
    expect(validateMobileNumber("1".repeat(21))).not.toBeNull();
    expect(validateMobileNumber(" ".repeat(5))).not.toBeNull();
    expect(validateMobileNumber("")).not.toBeNull();
    expect(validateMobileNumber("+94 77 123-4567")).toBeNull(); // the SRS has no format rule
  });

  it("requires one of the two phone types", () => {
    expect(validatePhoneType(null)).not.toBeNull();
    expect(validatePhoneType("")).not.toBeNull();
    expect(validatePhoneType("LANDLINE")).not.toBeNull();
    expect(validatePhoneType("FEATURE_PHONE")).toBeNull();
    expect(validatePhoneType("SMARTPHONE")).toBeNull();
  });

  it("accepts contact details iff at most 255 characters after trimming (optional)", () => {
    fc.assert(
      fc.property(text(300), (value) => {
        expect(validateContactDetails(value) === null).toBe(value.trim().length <= 255);
      }),
      { numRuns: 300 },
    );
    expect(validateContactDetails("")).toBeNull();
    expect(validateContactDetails("a".repeat(255))).toBeNull();
    expect(validateContactDetails("a".repeat(256))).not.toBeNull();
  });
});

describe("bank details validation (REQ-FUNC-FARMCC.3, TBD-16)", () => {
  it("bank name: required, at most 100", () => {
    fc.assert(
      fc.property(text(120), (value) => {
        const trimmed = value.trim();
        expect(validateBankName(value) === null).toBe(trimmed.length >= 1 && trimmed.length <= 100);
      }),
      { numRuns: 300 },
    );
    expect(validateBankName("b".repeat(100))).toBeNull();
    expect(validateBankName("b".repeat(101))).not.toBeNull();
  });

  it("account holder: required, at most 100", () => {
    expect(validateAccountHolderName("h".repeat(100))).toBeNull();
    expect(validateAccountHolderName("h".repeat(101))).not.toBeNull();
    expect(validateAccountHolderName("   ")).not.toBeNull();
  });

  it("account number: required, at most 50 characters AND at most 150 UTF-8 bytes", () => {
    fc.assert(
      fc.property(text(60), (value) => {
        const trimmed = value.trim();
        const expected = trimmed.length >= 1 && trimmed.length <= 50 && bytes(trimmed) <= 150;
        expect(validateAccountNumber(value) === null).toBe(expected);
      }),
      { numRuns: 500 },
    );
  });

  it("applies the 50/51 character and 150-byte boundaries, with multi-byte characters", () => {
    expect(validateAccountNumber("1".repeat(50))).toBeNull();
    expect(validateAccountNumber("1".repeat(51))).not.toBeNull();
    const at150 = "€".repeat(50); // 50 characters, exactly 150 bytes
    expect(bytes(at150)).toBe(150);
    expect(validateAccountNumber(at150)).toBeNull();
    expect(validateAccountNumber(at150 + "€")).not.toBeNull();
    expect(validateAccountNumber("   ")).not.toBeNull();
  });

  it("has no digits-only or length-pattern rule (TBD-16)", () => {
    expect(validateAccountNumber("AB-12 34/56")).toBeNull();
    expect(validateAccountNumber("1")).toBeNull();
  });
});

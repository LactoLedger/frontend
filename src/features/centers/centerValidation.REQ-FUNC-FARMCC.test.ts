import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validateCenterName, validateCenterRegion } from "./centerValidation";
import { validateStaffPassword, validateStaffRole, validateStaffUsername } from "./staffValidation";

const unit = fc.constantFrom("a", "Z", " ", "\t", "é", "€", "😀", "1");
const bytes = (value: string) => new TextEncoder().encode(value).length;
const hasWhitespace = (value: string) => [...value].some((c) => /\s/u.test(c));

describe("Collection Center validation (REQ-FUNC-FARMCC.5)", () => {
  it("name: required, at most 150 after trimming", () => {
    fc.assert(
      fc.property(fc.string({ unit, maxLength: 170 }), (value) => {
        const trimmed = value.trim();
        expect(validateCenterName(value) === null).toBe(trimmed.length >= 1 && trimmed.length <= 150);
      }),
      { numRuns: 300 },
    );
    expect(validateCenterName("n".repeat(150))).toBeNull();
    expect(validateCenterName("n".repeat(151))).not.toBeNull();
    expect(validateCenterName("   ")).not.toBeNull();
  });

  it("region: required, at most 100 after trimming", () => {
    fc.assert(
      fc.property(fc.string({ unit, maxLength: 120 }), (value) => {
        const trimmed = value.trim();
        expect(validateCenterRegion(value) === null).toBe(trimmed.length >= 1 && trimmed.length <= 100);
      }),
      { numRuns: 300 },
    );
    expect(validateCenterRegion("r".repeat(100))).toBeNull();
    expect(validateCenterRegion("r".repeat(101))).not.toBeNull();
  });
});

describe("Staff/Admin account validation (REQ-FUNC-FARMCC.6, TBD-23)", () => {
  it("username: 1 to 50 non-whitespace characters, counted by code points", () => {
    fc.assert(
      fc.property(fc.string({ unit, maxLength: 60 }), (value) => {
        const length = [...value].length;
        const expected = length >= 1 && length <= 50 && !hasWhitespace(value);
        expect(validateStaffUsername(value) === null).toBe(expected);
      }),
      { numRuns: 500 },
    );
    expect(validateStaffUsername("😀".repeat(50))).toBeNull();
    expect(validateStaffUsername("😀".repeat(51))).not.toBeNull();
    expect(validateStaffUsername("two words")).not.toBeNull();
  });

  it("password: at least 8 characters and at most 72 UTF-8 bytes", () => {
    fc.assert(
      fc.property(fc.string({ unit, maxLength: 90 }), (value) => {
        const expected = value.length >= 8 && bytes(value) <= 72;
        expect(validateStaffPassword(value) === null).toBe(expected);
      }),
      { numRuns: 500 },
    );
  });

  it("applies the 7/8 character and 72/73 byte boundaries", () => {
    expect(validateStaffPassword("a".repeat(7))).not.toBeNull();
    expect(validateStaffPassword("a".repeat(8))).toBeNull();
    expect(validateStaffPassword("a".repeat(72))).toBeNull();
    expect(validateStaffPassword("a".repeat(73))).not.toBeNull();
    const at72 = "é".repeat(36);
    expect(bytes(at72)).toBe(72);
    expect(validateStaffPassword(at72)).toBeNull();
    expect(validateStaffPassword(at72 + "a")).not.toBeNull();
    expect(validateStaffPassword("        ")).toBeNull(); // only the two documented rules (TBD-23)
  });

  it("role: required, STAFF or ADMIN", () => {
    expect(validateStaffRole(null)).not.toBeNull();
    expect(validateStaffRole("OWNER")).not.toBeNull();
    expect(validateStaffRole("STAFF")).toBeNull();
    expect(validateStaffRole("ADMIN")).toBeNull();
  });
});

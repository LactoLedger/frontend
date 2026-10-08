import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  REASON_MAX,
  todayLocalIsoDate,
  toDisbursementRequest,
  validateAmount,
  validateDate,
  validateDisputeReason,
  validateFrequency,
  validateMethod,
  validateReversalReason,
} from "./disbursementValidation";

const AMOUNT_MESSAGE = "Enter the amount, more than 0, with at most 2 digits after the dot.";

describe("validateAmount (REQ-FUNC-DISB.1, SRS B.6 DECIMAL(15,2))", () => {
  it.each(["1", "0.01", "10.5", "250.00", "007.50", "9999999999999.99", "1234567890123"])(
    "accepts %s",
    (text) => expect(validateAmount(text)).toBeNull(),
  );

  it.each(["", "  ", "0", "0.00", "00.0", "-5", "abc", "1,5", "1.", ".5", "1.234", "12345678901234", "1e3", "Infinity", "5 0"])(
    "rejects %j with the plain message",
    (text) => expect(validateAmount(text)).toBe(AMOUNT_MESSAGE),
  );

  it("property: accepted iff 1 to 13 integer digits, 0 to 2 decimals and not zero", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }), (text) => {
        const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
        const oracle =
          match !== null &&
          match[1].replace(/^0+(?=\d)/, "").length <= 13 &&
          (match[2] ?? "").length <= 2 &&
          /[1-9]/.test(match[1] + (match[2] ?? ""));
        expect(validateAmount(text) === null).toBe(oracle);
      }),
      { numRuns: 1000 },
    );
  });
});

describe("toDisbursementRequest: the only place the amount becomes a number (REQ-FUNC-DISB.1)", () => {
  const amountText = fc
    .tuple(
      fc.stringMatching(/^[0-9]{1,13}$/),
      fc.option(fc.stringMatching(/^[0-9]{1,2}$/), { nil: undefined }),
    )
    .map(([whole, fraction]) => (fraction === undefined ? whole : `${whole}.${fraction}`))
    .filter((text) => validateAmount(text) === null);

  const canonical = (text: string) => {
    const [whole, fraction = ""] = text.split(".");
    const wholeClean = whole.replace(/^0+(?=\d)/, "");
    const fractionClean = fraction.replace(/0+$/, "");
    return fractionClean === "" ? wholeClean : `${wholeClean}.${fractionClean}`;
  };

  it("property: no precision loss up to 13 + 2 digits (printing the number back gives the same decimal)", () => {
    fc.assert(
      fc.property(amountText, (text) => {
        const request = toDisbursementRequest({
          farmerId: "f",
          method: "CASH",
          amount: text,
          date: "2026-01-01",
          frequencyContext: "WEEKLY",
        });
        expect(typeof request.amount).toBe("number");
        expect(String(request.amount)).toBe(canonical(text));
      }),
      { numRuns: 2000 },
    );
  });

  it("builds exactly the five SRS fields", () => {
    expect(
      toDisbursementRequest({
        farmerId: "f1",
        method: "BANK",
        amount: " 12.50 ",
        date: "2026-03-01",
        frequencyContext: "MONTHLY",
      }),
    ).toEqual({ farmerId: "f1", method: "BANK", amount: 12.5, date: "2026-03-01", frequencyContext: "MONTHLY" });
  });
});

describe("validateDate (REQ-FUNC-DISB.1): a real calendar date, no future or age rule", () => {
  it.each(["2026-03-31", "2024-02-29", "2000-02-29", "2099-12-31", "1999-01-01"])("accepts %s", (text) =>
    expect(validateDate(text)).toBeNull(),
  );
  it.each(["", "2026-02-30", "2025-02-29", "1900-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "26-01-01", "2026/01/01", "2026-1-1", "abcd-ef-gh"])(
    "rejects %j",
    (text) => expect(validateDate(text)).not.toBeNull(),
  );
});

describe("method, frequency and reasons", () => {
  it("require an explicit choice", () => {
    expect(validateMethod(null)).not.toBeNull();
    expect(validateMethod("WIRE")).not.toBeNull();
    expect(validateMethod("BANK")).toBeNull();
    expect(validateMethod("CASH")).toBeNull();
    expect(validateFrequency(null)).not.toBeNull();
    expect(validateFrequency("DAILY")).not.toBeNull();
    expect(validateFrequency("WEEKLY")).toBeNull();
    expect(validateFrequency("MONTHLY")).toBeNull();
  });

  it.each([validateDisputeReason, validateReversalReason])("reasons are required after trim and at most %#", (validate) => {
    expect(validate("")).not.toBeNull();
    expect(validate("   \n ")).not.toBeNull();
    expect(validate("Wrong amount")).toBeNull();
    expect(validate("x".repeat(REASON_MAX))).toBeNull();
    expect(validate("x".repeat(REASON_MAX + 1))).not.toBeNull();
    expect(validate(`  ${"x".repeat(REASON_MAX)}  `)).toBeNull(); // limit applies after trim
  });
});

describe("todayLocalIsoDate: the device's LOCAL date, not UTC (REQ-FUNC-DISB.1)", () => {
  const SRI_LANKA = 330;
  it.each([
    ["2026-03-31T18:29:00Z", SRI_LANKA, "2026-03-31"],
    ["2026-03-31T18:30:00Z", SRI_LANKA, "2026-04-01"], // 00:00 in Sri Lanka
    ["2026-03-31T20:00:00Z", SRI_LANKA, "2026-04-01"], // 01:30 local; UTC date is still the 31st
    ["2026-01-01T03:00:00Z", -480, "2025-12-31"], // UTC-8
    ["2026-12-31T23:00:00Z", 840, "2027-01-01"], // UTC+14
    ["2026-06-15T12:00:00Z", 0, "2026-06-15"],
    ["2024-02-29T23:59:00Z", 60, "2024-03-01"],
  ])("%s at offset %d minutes gives %s", (iso, offset, expected) => {
    expect(todayLocalIsoDate(new Date(iso), offset)).toBe(expected);
  });

  it("differs from the UTC date in the Sri Lanka early morning window", () => {
    const instant = new Date("2026-03-31T20:00:00Z");
    expect(instant.toISOString().slice(0, 10)).toBe("2026-03-31");
    expect(todayLocalIsoDate(instant, SRI_LANKA)).toBe("2026-04-01");
  });

  it("property: always a valid YYYY-MM-DD for any instant and real offset", () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date("1971-01-01T00:00:00Z"), max: new Date("2099-12-31T00:00:00Z"), noInvalidDate: true }),
        fc.integer({ min: -720, max: 840 }),
        (instant, offset) => {
          expect(validateDate(todayLocalIsoDate(instant, offset))).toBeNull();
        },
      ),
    );
  });

  it("defaults to the machine offset without needing an argument", () => {
    const now = new Date("2026-05-05T10:00:00Z");
    expect(todayLocalIsoDate(now)).toBe(todayLocalIsoDate(now, -now.getTimezoneOffset()));
  });
});

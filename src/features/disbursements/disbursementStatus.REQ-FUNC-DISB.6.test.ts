import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { allowedActions, isUnderDispute, KNOWN_STATUSES, statusLabel, statusTone } from "./disbursementStatus";

describe("status table (REQ-FUNC-DISB.3 to .7)", () => {
  it("uses the plain labels", () => {
    expect(statusLabel("INITIATED")).toBe("Proof of Payment needed");
    expect(statusLabel("PROOF_UPLOADED")).toBe("Checking proof");
    expect(statusLabel("CONFIRMED")).toBe("Confirmed");
    expect(statusLabel("DISPUTED")).toBe("Disputed");
    expect(statusLabel("FLAGGED")).toBe("Flagged");
    expect(statusLabel("SOMETHING_NEW")).toBe("Unknown status");
  });

  it("allows the documented actions per status", () => {
    expect(allowedActions({ status: "INITIATED" })).toEqual(["upload-proof"]);
    expect(allowedActions({ status: "CONFIRMED" })).toEqual(["flag"]);
    expect(allowedActions({ status: "DISPUTED" })).toEqual(["reversal"]);
    expect(allowedActions({ status: "FLAGGED" })).toEqual(["reversal"]);
    expect(allowedActions({ status: "PROOF_UPLOADED" })).toEqual([]);
  });

  it("does not allow Flag on a Reversal record (assumption)", () => {
    expect(allowedActions({ status: "CONFIRMED", reversalOfDisbursementId: "orig-1" })).toEqual([]);
  });

  it("treats DISPUTED and FLAGGED as one under-dispute state", () => {
    expect(isUnderDispute("DISPUTED")).toBe(true);
    expect(isUnderDispute("FLAGGED")).toBe(true);
    expect(isUnderDispute("CONFIRMED")).toBe(false);
  });

  it("property: every status has a label, a tone and an action set; only CONFIRMED allows Flag", () => {
    fc.assert(
      fc.property(fc.constantFrom(...KNOWN_STATUSES), fc.option(fc.string({ minLength: 1 }), { nil: null }), (status, reversalOf) => {
        expect(statusLabel(status)).not.toBe("Unknown status");
        expect(statusTone(status)).toBeDefined();
        const actions = allowedActions({ status, reversalOfDisbursementId: reversalOf });
        expect(Array.isArray(actions)).toBe(true);
        if (actions.includes("flag")) expect(status).toBe("CONFIRMED");
      }),
    );
    fc.assert(
      fc.property(fc.string(), (status) => {
        if (status !== "CONFIRMED") expect(allowedActions({ status })).not.toContain("flag");
      }),
    );
  });
});

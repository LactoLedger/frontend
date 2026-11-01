import { describe, expect, it } from "vitest";
import { centerIds, checkAggregate, forbiddenKeys, isLocalHost, sameIds } from "../../scripts/smoke-aggregate.helpers.mjs";

// Pure helpers of scripts/smoke-aggregate.mjs (the real-backend smoke script, not part of verify).

const meta = { total: 1, page: 1, limit: 100, totalPages: 1 };
const period = { from: "2019-06-01", to: "2019-06-30" };
const center = { collectionCenterId: "id-1", name: "A", region: "North" };

describe("smoke script: localhost check (REQ-FUNC-AUTH.4)", () => {
  it("accepts only localhost, 127.0.0.1 and [::1]", () => {
    for (const ok of ["http://localhost:8080", "http://127.0.0.1:8080", "http://[::1]:8080", "https://localhost"]) {
      expect(isLocalHost(ok), ok).toBe(true);
    }
    for (const bad of ["https://api.example.com", "http://10.0.0.5:8080", "http://localhost.evil.com", "not a url", "", "http://192.168.1.4"]) {
      expect(isLocalHost(bad), bad).toBe(false);
    }
  });
});

describe("smoke script: key scan (REQ-FUNC-AUTH.4)", () => {
  it("finds a forbidden key at any depth, in arrays, and ignores collectionCenterId", () => {
    expect(forbiddenKeys({ data: { centers: [{ collectionCenterId: "x", name: "A" }] } })).toEqual([]);
    expect(forbiddenKeys({ data: { centers: [{ farmerId: "x" }] } })).toEqual(["data.centers[0].farmerId"]);
    const found = forbiddenKeys({
      a: { mobileNumber: 1, b: [{ proofOfPayment: 1 }, { reasonCode: 2 }] },
      staffId: 3,
      intakeCount: 4,
      ledger: 5,
      bankAccount: 6,
      disbursements: 7,
    });
    expect(found.sort()).toEqual(
      ["a.b[0].proofOfPayment", "a.b[1].reasonCode", "a.mobileNumber", "bankAccount", "disbursements", "intakeCount", "ledger", "staffId"].sort(),
    );
  });

  it("handles null, primitives and empty values", () => {
    expect(forbiddenKeys(null)).toEqual([]);
    expect(forbiddenKeys("farmer")).toEqual([]);
    expect(forbiddenKeys({})).toEqual([]);
  });
});

describe("smoke script: shape checks (REQ-FUNC-AUTH.4)", () => {
  const volume = { success: true, error: null, meta, data: { period, totalVolumeLiters: 43.5, centers: [{ ...center, totalVolumeLiters: 0 }] } };
  const quality = {
    success: true,
    error: null,
    meta,
    data: { period, averageFatPercent: null, averageSnfPercent: 8.1, centers: [{ ...center, averageFatPercent: null, averageSnfPercent: null }] },
  };
  const payouts = {
    success: true,
    error: null,
    meta,
    data: { period, earnedAmount: 1, paidAmount: 2, reversedAmount: 0, centers: [{ ...center, earnedAmount: 1, paidAmount: 2, reversedAmount: 0 }] },
  };

  it("accepts a correct body for each route (null averages are allowed)", () => {
    expect(checkAggregate("volume", volume)).toEqual([]);
    expect(checkAggregate("quality", quality)).toEqual([]);
    expect(checkAggregate("payouts", payouts)).toEqual([]);
  });

  it("reports a decimal string, a null total, a bad day, a missing meta and a wrong envelope", () => {
    expect(checkAggregate("volume", { ...volume, data: { ...volume.data, totalVolumeLiters: "43.50" } })).toContain("data.totalVolumeLiters is not a JSON number");
    expect(checkAggregate("payouts", { ...payouts, data: { ...payouts.data, earnedAmount: null } })).toContain("data.earnedAmount is null");
    expect(checkAggregate("volume", { ...volume, data: { ...volume.data, period: { from: "1 Jun", to: "2019-06-30" } } })).toContain(
      "data.period.from/to are not yyyy-MM-dd",
    );
    expect(checkAggregate("volume", { ...volume, meta: null })).toContain("meta.total is not an integer");
    expect(checkAggregate("volume", { ...volume, success: false, error: "x" })).toEqual(expect.arrayContaining(["success is not true", "error is not null"]));
    expect(checkAggregate("volume", { ...volume, data: { ...volume.data, centers: "no" } })).toContain("data.centers is not an array");
    expect(checkAggregate("volume", null)).toEqual(["body is not an object"]);
    expect(
      checkAggregate("quality", { ...quality, data: { ...quality.data, centers: [{ ...center, averageFatPercent: "4", averageSnfPercent: 1 }] } }),
    ).toContain("centers[0].averageFatPercent is not a JSON number");
  });

  it("compares the Center ids in order", () => {
    expect(centerIds(volume)).toEqual(["id-1"]);
    expect(centerIds(null)).toEqual([]);
    expect(sameIds(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameIds(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameIds(["a"], ["a", "b"])).toBe(false);
  });
});

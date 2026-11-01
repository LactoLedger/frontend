import { describe, expect, it } from "vitest";
import { joinCenters } from "./joinCenters";
import type { ReportParts } from "./joinCenters";

const period = { from: "2026-11-01", to: "2026-11-30" };
const meta = { total: 2, page: 1, limit: 20, totalPages: 1 };

function parts(): ReportParts {
  return {
    volume: {
      period,
      totalVolumeLiters: 30,
      centers: [
        { collectionCenterId: "a", name: "Alpha", region: "R1", totalVolumeLiters: 10 },
        { collectionCenterId: "b", name: "Beta", region: "R2", totalVolumeLiters: 20 },
      ],
    },
    quality: {
      period,
      averageFatPercent: 4,
      averageSnfPercent: 8,
      centers: [
        { collectionCenterId: "a", name: "Alpha", region: "R1", averageFatPercent: 4.1, averageSnfPercent: null },
        { collectionCenterId: "b", name: "Beta", region: "R2", averageFatPercent: null, averageSnfPercent: 8.2 },
      ],
    },
    payouts: {
      period,
      earnedAmount: 3,
      paidAmount: 2,
      reversedAmount: 1,
      centers: [
        { collectionCenterId: "a", name: "Alpha", region: "R1", earnedAmount: 1, paidAmount: 2, reversedAmount: 0 },
        { collectionCenterId: "b", name: "Beta", region: "R2", earnedAmount: 2, paidAmount: 0, reversedAmount: 1 },
      ],
    },
    metas: [meta, { ...meta }, { ...meta }],
  };
}

describe("joinCenters (REQ-FUNC-AUTH.4)", () => {
  it("joins the three answers by id, in the volume order, copying values as received", () => {
    const result = joinCenters(parts());
    expect(result).toEqual({
      kind: "ok",
      rows: [
        { collectionCenterId: "a", name: "Alpha", region: "R1", volume: 10, fat: 4.1, snf: null, earned: 1, paid: 2, reversed: 0 },
        { collectionCenterId: "b", name: "Beta", region: "R2", volume: 20, fat: null, snf: 8.2, earned: 2, paid: 0, reversed: 1 },
      ],
    });
  });

  it("is a mismatch when the ids differ, in any answer", () => {
    const quality = parts();
    quality.quality.centers[1].collectionCenterId = "z";
    expect(joinCenters(quality).kind).toBe("mismatch");
    const payouts = parts();
    payouts.payouts.centers.pop();
    expect(joinCenters(payouts).kind).toBe("mismatch");
  });

  it("is a mismatch when the order differs", () => {
    const input = parts();
    input.payouts.centers.reverse();
    expect(joinCenters(input).kind).toBe("mismatch");
  });

  it("is a mismatch when total, page or limit differ, or a meta is missing", () => {
    for (const change of [{ total: 3 }, { page: 2 }, { limit: 50 }]) {
      const input = parts();
      input.metas[2] = { ...meta, ...change };
      expect(joinCenters(input).kind, JSON.stringify(change)).toBe("mismatch");
    }
    const missing = parts();
    missing.metas[1] = null;
    expect(joinCenters(missing).kind).toBe("mismatch");
  });

  it("does not mutate its input", () => {
    const input = parts();
    const copy = structuredClone(input);
    joinCenters(input);
    expect(input).toEqual(copy);
  });
});

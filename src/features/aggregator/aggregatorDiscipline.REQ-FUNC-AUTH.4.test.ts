/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findViolations as scan, sourceFiles, stripNoise } from "../../test/ledgerScan";

// REQ-FUNC-AUTH.4: the Aggregator Management surface is read-only and shows what the backend sends.
// This scans every aggregator source file for: a write HTTP method, an import of a Staff or Farmer
// module, and any numeric operation on a money or measure value.

const MONEY_AND_MEASURES = "amount|balance|volume|liters|fat|snf";
const findNumeric = (code: string) => scan(code, MONEY_AND_MEASURES);

const FORBIDDEN_IMPORT =
  /from\s+['"][^'"]*(?:\/features\/(?!aggregator)\w+|farmersApi|intakesApi|disbursementsApi|inquiriesApi|centersApi|portalApi|StaffShell|PortalShell)[^'"]*['"]/;

const FILES = [
  "src/api/aggregatorApi.ts",
  "src/api/aggregatorTypes.ts",
  "src/components/shell/AggregatorShell.tsx",
  ...["src/pages/aggregator", "src/features/aggregator"].filter(existsSync).flatMap(sourceFiles),
];

function findWriteMethods(code: string): string[] {
  const clean = stripNoise(code);
  const quoted = /["'`](?:POST|PUT|PATCH|DELETE)["'`]/.test(code);
  return /\bmethod\s*:/.test(clean) || quoted ? ["write method"] : [];
}
function findForbiddenImports(code: string): string[] {
  return FORBIDDEN_IMPORT.test(code) ? ["Staff/Farmer import"] : [];
}

describe("aggregator discipline (REQ-FUNC-AUTH.4)", () => {
  it("the scanner fails on a fixture string for each rule", () => {
    for (const line of [
      "const t = totalVolumeLiters + 1;",
      "const n = Number(averageFatPercent);",
      "const r = earnedAmount - paidAmount;",
      "const x = centers.totalVolumeLiters.toFixed(2);",
      "if (averageSnfPercent > 8) {}",
      "const k = Math.round(totalVolumeLiters);",
      "const n = parseFloat(paidAmount);",
    ]) {
      expect(findNumeric(line), line).not.toEqual([]);
    }
    expect(findWriteMethods("request(path, { method: 'POST' })")).not.toEqual([]);
    expect(findWriteMethods("fetch(url, { method: 'DELETE' })")).not.toEqual([]);
    expect(findForbiddenImports("import { listFarmers } from '../api/farmersApi'")).not.toEqual([]);
    expect(findForbiddenImports("import X from '../features/disbursements/DisbursementList'")).not.toEqual([]);
    expect(findForbiddenImports("import { getPortalToken } from '../api/portalApi'")).not.toEqual([]);
  });

  it("the scanner leaves harmless code alone", () => {
    for (const line of [
      "// totalVolumeLiters + 1 is never computed",
      "const text = String(row.totalVolumeLiters);",
      "const { earnedAmount } = data;",
      "params.set('page', String(page));",
      "return request<T>(path, { auth: true });",
    ]) {
      expect(findNumeric(line), line).toEqual([]);
      expect(findWriteMethods(line), line).toEqual([]);
    }
  });

  it("scans a meaningful set of files", () => {
    expect(FILES).toEqual(
      expect.arrayContaining([
        "src/api/aggregatorApi.ts",
        "src/api/aggregatorTypes.ts",
        "src/components/shell/AggregatorShell.tsx",
      ]),
    );
    expect(FILES.some((path) => path.endsWith("AggregatorLoginPage.tsx"))).toBe(true);
  });

  it("no aggregator file uses a write method, imports Staff/Farmer code, or computes with a value", () => {
    const found: string[] = [];
    for (const path of FILES) {
      const code = readFileSync(path, "utf8");
      for (const v of [...findWriteMethods(code), ...findForbiddenImports(code), ...findNumeric(code)]) {
        found.push(`${path}: ${v}`);
      }
    }
    expect(found).toEqual([]);
  });
});

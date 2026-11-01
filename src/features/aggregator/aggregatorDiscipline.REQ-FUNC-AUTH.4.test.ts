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

const name = (path: string) => path.split(/[\\/]/).pop() ?? path;
const read = (path: string) => stripNoise(readFileSync(path, "utf8"));
const UI_FILES = ["src/pages/aggregator", "src/features/aggregator"].flatMap(sourceFiles);
const SCALE_FILE = "barScale.ts";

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
      // barScale.ts is the only geometry file (fractions, never rendered): exempt from the numeric scan only.
      const numeric = name(path) === SCALE_FILE ? [] : findNumeric(code);
      for (const v of [...findWriteMethods(code), ...findForbiddenImports(code), ...numeric]) {
        found.push(`${path}: ${v}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("barScale.ts is the only file that converts values to numbers", () => {
    const converting = UI_FILES.filter((path) => /\bNumber\(|\bMath\.max\(/.test(read(path)));
    expect(converting.map(name)).toEqual([SCALE_FILE]);
  });

  it("decimalText.ts uses text operations only", () => {
    const code = read("src/features/aggregator/decimalText.ts");
    expect(code).not.toMatch(/\bMath\./);
    expect(code).not.toMatch(/\bNumber\b/);
  });

  it("no other file parses, rounds or formats numbers", () => {
    const found = UI_FILES.filter(
      (path) =>
        name(path) !== SCALE_FILE &&
        /\bparseFloat\b|\bparseInt\b|\.toFixed\b|\.toLocaleString\b|\bIntl\b/.test(read(path)),
    );
    expect(found.map(name)).toEqual([]);
  });

  it("components only import scaleBars from barScale and never render a fraction as text", () => {
    for (const path of UI_FILES.filter((file) => file.endsWith(".tsx"))) {
      const source = readFileSync(path, "utf8");
      for (const match of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]\.\/barScale['"]/g)) {
        const imported = match[1].split(",").map((part) => part.trim()).filter(Boolean);
        expect(imported, path).toEqual(["scaleBars"]);
      }
      expect(stripNoise(source), path).not.toMatch(/\{\s*(?:String\()?\s*fractions\b[^}]*\}\s*<\//);
    }
  });

  it("no dashboard file has a form, link, input, textarea or a click handler on a row, cell or list item", () => {
    const found: string[] = [];
    // The login page is the one place with a form and text inputs.
    const dashboardFiles = UI_FILES.filter((file) => file.endsWith(".tsx") && name(file) !== "AggregatorLoginPage.tsx");
    expect(dashboardFiles.map(name)).toEqual(expect.arrayContaining(["AggregateDashboardView.tsx", "CenterTable.tsx"]));
    for (const path of dashboardFiles) {
      const source = readFileSync(path, "utf8");
      if (/<form\b|<a[\s>]|<input\b|<textarea\b/.test(source)) found.push(`${path}: form/link/input`);
      if (/<(?:tr|td|li)\b[^>]*\bonClick\b/.test(source)) found.push(`${path}: click on tr/td/li`);
    }
    expect(found).toEqual([]);
  });

  it("the scanner for the UI rules fails on a fixture", () => {
    expect(/<form\b|<a[\s>]|<input\b|<textarea\b/.test("<a href='/x'>x</a>")).toBe(true);
    expect(/<(?:tr|td|li)\b[^>]*\bonClick\b/.test("<tr onClick={go}>")).toBe(true);
  });
});

/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findViolations, sourceFiles, stripNoise } from "../../test/ledgerScan";

// REQ-FUNC-PORTAL.4/.5: the Farmer Portal shows what the backend sends. The client never does
// arithmetic, comparison or formatting on a displayed value. The ONLY value-to-number conversion is
// chartScale.ts (geometry, never rendered). Decimal text is padded with TEXT operations only.

const ROOT = "src/features/portal";
const files = sourceFiles(ROOT);
const name = (path: string) => path.split(/[\\/]/).pop() ?? path;
const read = (path: string) => stripNoise(readFileSync(path, "utf8"));
const others = files.filter((path) => name(path) !== "chartScale.ts");
const components = files.filter((path) => path.endsWith(".tsx"));

describe("Farmer Portal discipline (REQ-FUNC-PORTAL.4)", () => {
  it("the scanner catches arithmetic on a portal value", () => {
    expect(findViolations("const x = earnedAmount + 1")).not.toEqual([]);
    expect(findViolations("const y = Number(paidAmount)")).not.toEqual([]);
    expect(findViolations("const t = point.reversedAmount.toFixed(2)")).not.toEqual([]);
  });

  it("scans a meaningful set of files", () => {
    expect(files.map(name)).toEqual(expect.arrayContaining(["chartScale.ts", "decimalText.ts", "DashboardView.tsx"]));
  });

  it("no portal file has a numeric operation on an amount or balance", () => {
    const found = others.flatMap((path) => findViolations(readFileSync(path, "utf8")).map((v) => `${path}: ${v}`));
    expect(found).toEqual([]);
  });

  it("no file except chartScale.ts parses, rounds or formats numbers", () => {
    const found = others.filter((path) =>
      /\bNumber\(|\bparseFloat\b|\bparseInt\b|\.toFixed\b|\.toLocaleString\b|\bIntl\b|\bMath\.max\(/.test(read(path)),
    );
    expect(found.map(name)).toEqual([]);
  });

  it("chartScale.ts is the only file that converts values to numbers", () => {
    const converting = files.filter((path) => /\bNumber\(|\bMath\.max\(/.test(read(path)));
    expect(converting.map(name)).toEqual(["chartScale.ts"]);
  });

  it("decimalText.ts uses text operations only", () => {
    const code = read(`${ROOT}/decimalText.ts`);
    expect(code).not.toMatch(/\bMath\./);
    expect(code).not.toMatch(/\bNumber\b/);
  });

  it("components only call scaleSeries/scaleGroup and never render a fraction as text", () => {
    for (const path of components) {
      const source = readFileSync(path, "utf8");
      for (const match of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]\.\/chartScale['"]/g)) {
        const imported = match[1].split(",").map((part) => part.trim()).filter(Boolean);
        expect(imported.every((item) => item === "scaleSeries" || item === "scaleGroup"), path).toBe(true);
      }
      expect(stripNoise(source), path).not.toMatch(/\{\s*(?:String\()?\s*fractions\b[^}]*\}\s*<\//);
    }
  });
});

/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// REQ-FUNC-LEDGER.3/.4: the backend enforces the Ledger; the client never does ledger arithmetic.
// This scans the Disbursement feature and the API layer for any numeric operation on an amount or
// a balance. The ONLY allowed number conversion is toDisbursementRequest.

const ROOTS = ["src/features/disbursements", "src/api"];
const ALLOWED_NUMBER_CONVERSION = { file: "disbursementValidation.ts", occurrences: 1 };

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    const isSource = /\.(ts|tsx)$/.test(name);
    const isTestFile = /\.test\.|testUtils/.test(name);
    return isSource && !isTestFile ? [path] : [];
  });
}

// Removes comments and string/template literal contents so words in prose cannot trigger a match.
export function stripNoise(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/`(?:\\.|[^`\\])*`/g, "``")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''");
}

const NAME = String.raw`\w*(?:amount|balance)\w*`;
const FORBIDDEN: [string, RegExp][] = [
  ["parseFloat/parseInt", /\b(?:parseFloat|parseInt)\b/],
  ["Number.parseFloat/Number.parseInt", /\bNumber\.parse(?:Float|Int)\b/],
  ["Number() or unary plus applied to an amount or balance", new RegExp(String.raw`\bNumber\(\s*[^)]*${NAME}|(?<![\w)\]])\+\s*${NAME}`, "i")],
  ["arithmetic after an amount or balance", new RegExp(String.raw`\b${NAME}\s*(?:[-+*/%]|\*\*)=?\s*[\w(]`, "i")],
  ["arithmetic before an amount or balance", new RegExp(String.raw`[\w)\]]\s*(?:[-+*/%]|\*\*)\s*${NAME}\b`, "i")],
  ["increment/decrement of an amount or balance", new RegExp(String.raw`${NAME}\s*(?:\+\+|--)|(?:\+\+|--)\s*${NAME}`, "i")],
  // Spaces on both sides tell a comparison from a generic such as request<FarmerBalance>.
  ["comparison with an amount or balance", new RegExp(String.raw`\b${NAME}\s+(?:<=|>=|<|>)\s+[\w(]|[\w)]\s+(?:<=|>=|<|>)\s+${NAME}\b`, "i")],
  ["Math on an amount or balance", new RegExp(String.raw`Math\.\w+\([^)]*${NAME}`, "i")],
  ["rounding or formatting an amount or balance", new RegExp(String.raw`${NAME}\)?\s*\.\s*(?:toFixed|toPrecision|toLocaleString)\b|Intl\.NumberFormat`, "i")],
  ["compareDecimal on a balance", /compareDecimal\([^)]*balance/i],
];

// toDisbursementRequest is the one allowed place where the amount text becomes a number; its body
// is checked separately below, so it is cut out of the general scan.
function withoutAllowedConversion(code: string): string {
  const start = code.indexOf("export function toDisbursementRequest");
  if (start < 0) return code;
  const end = code.indexOf("\n}\n", start);
  return code.slice(0, start) + code.slice(end + 3);
}

export function findViolations(code: string): string[] {
  const clean = stripNoise(withoutAllowedConversion(code));
  return FORBIDDEN.filter(([, pattern]) => pattern.test(clean)).map(([label]) => label);
}

describe("ledger discipline (REQ-FUNC-LEDGER.3, .4; Invariants 4 and 10)", () => {
  it("the scanner itself catches the operations it is meant to forbid", () => {
    const bad = [
      "const total = amount + fee;",
      "const left = balance - amount;",
      "if (amount > balance) {}",
      "const n = parseFloat(balance);",
      "const n = Number(balance);",
      "const n = +amount;",
      "balance += 1;",
      "const r = Math.round(amount);",
      "const text = amount.toFixed(2);",
      "const text = record.balance.toLocaleString();",
      "const x = fee * amount;",
      "amount++;",
    ];
    for (const line of bad) expect(findViolations(line), line).not.toEqual([]);
  });

  it("the scanner leaves harmless code alone (comments, strings, calls)", () => {
    const fine = [
      "// balance - amount is never computed here",
      'const text = "amount - balance";',
      "const label = String(record.amount);",
      "function validateAmount(text: string) { return text; }",
      "const { balance } = result;",
      "setBalance({ state: 'ready', text: String(result.balance) });",
    ];
    for (const line of fine) expect(findViolations(line), line).toEqual([]);
  });

  it("no source file under src/features/disbursements or src/api does any numeric operation on an amount or balance", () => {
    const files = ROOTS.flatMap(sourceFiles);
    expect(files.length).toBeGreaterThan(10);
    const found: string[] = [];
    for (const file of files) {
      const code = readFileSync(file, "utf8");
      for (const violation of findViolations(code)) found.push(`${file}: ${violation}`);
    }
    expect(found).toEqual([]);
  });

  it("the only number conversion is toDisbursementRequest", () => {
    const withConversion: string[] = [];
    for (const file of ROOTS.flatMap(sourceFiles)) {
      const clean = stripNoise(readFileSync(file, "utf8"));
      const count = (clean.match(/\bNumber\(/g) ?? []).length;
      if (count > 0) withConversion.push(`${file.split(/[\\/]/).pop()}:${count}`);
    }
    expect(withConversion).toEqual([`${ALLOWED_NUMBER_CONVERSION.file}:${ALLOWED_NUMBER_CONVERSION.occurrences}`]);

    const code = readFileSync("src/features/disbursements/disbursementValidation.ts", "utf8");
    const start = code.indexOf("export function toDisbursementRequest");
    const end = code.indexOf("\n}\n", start);
    expect(code.slice(start, end)).toContain("Number(values.amount");
  });

  it("the balance component only renders what it receives", () => {
    const code = readFileSync("src/features/disbursements/NewDisbursementForm.tsx", "utf8");
    expect(code).toContain("String(result.balance)");
    expect(code).toContain("`Current balance: ${balance.text}`");
  });
});

/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findViolations as scan, sourceFiles, stripNoise } from "../../test/ledgerScan";

// REQ-FUNC-LEDGER.3/.4: the backend enforces the Ledger; the client never does ledger arithmetic.
// This scans the Disbursement feature and the API layer for any numeric operation on an amount or
// a balance. The ONLY allowed number conversion is toDisbursementRequest.

const ROOTS = ["src/features/disbursements", "src/api"];
const ALLOWED_NUMBER_CONVERSION = { file: "disbursementValidation.ts", occurrences: 1 };

// toDisbursementRequest is the one allowed place where the amount text becomes a number; its body
// is checked separately below, so it is cut out of the general scan.
function withoutAllowedConversion(code: string): string {
  const start = code.indexOf("export function toDisbursementRequest");
  if (start < 0) return code;
  const end = code.indexOf("\n}\n", start);
  return code.slice(0, start) + code.slice(end + 3);
}

export function findViolations(code: string): string[] {
  return scan(withoutAllowedConversion(code));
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

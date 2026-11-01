/// <reference types="node" />
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Shared by the ledger discipline tests (REQ-FUNC-LEDGER.3/.4, REQ-FUNC-PORTAL.4): a source scanner for
// numeric operations on an amount or a balance. Not a test file.

export function sourceFiles(dir: string): string[] {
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

// `names` is the alternation of words that mark a value as money or a measure.
function forbidden(names: string): [string, RegExp][] {
  const NAME = String.raw`\w*(?:${names})\w*`;
  return [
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
}

const FORBIDDEN = forbidden("amount|balance");

// Default: amounts and balances. Pass another alternation (e.g. "amount|balance|volume|fat|snf") to widen it.
export function findViolations(code: string, names?: string): string[] {
  const clean = stripNoise(code);
  return (names === undefined ? FORBIDDEN : forbidden(names)).filter(([, pattern]) => pattern.test(clean)).map(([label]) => label);
}

// Checks the production build in dist/ (run after `npm run build`; `npm run verify` does both).
// Fails when mock code or the MSW worker could reach production, then prints the precache entry
// count and the bundle sizes. No dependencies.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const problems = [];

if (!existsSync(DIST)) {
  console.error("dist/ not found. Run `npm run build` first.");
  process.exit(1);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = walk(DIST);
const rel = (file) => relative(DIST, file).split("\\").join("/");

// 1. The MSW worker file must not be shipped.
for (const file of files) {
  if (/mockServiceWorker/i.test(rel(file))) problems.push(`MSW worker file in dist: ${rel(file)}`);
}

// 2. No MSW code, mock data or mock-only branches inside any script.
const FORBIDDEN_TOKENS = [
  "mockServiceWorker",
  "@mswjs",
  "setupWorker",
  "HttpResponse",
  "VITE_USE_MOCKS",
  "mocks/handlers",
  "demo-admin",
  "Demo Collection Center",
  "Aaa Alpha 2019", // src/mocks/realBackendFixtures.ts
  "mock-aggregator-token",
];
for (const file of files.filter((f) => /\.(js|mjs|html|map)$/.test(f))) {
  const text = readFileSync(file, "utf8");
  for (const token of FORBIDDEN_TOKENS) {
    if (text.includes(token)) problems.push(`"${token}" found in ${rel(file)}`);
  }
}

// 3. The built Service Worker's precache must not list a mock file.
const swPath = join(DIST, "sw.js");
let precacheCount = 0;
if (!existsSync(swPath)) {
  problems.push("dist/sw.js not found");
} else {
  const sw = readFileSync(swPath, "utf8");
  // The injected manifest is a JSON array of { revision, url } objects (keys in either order).
  const entry = /\{\s*"revision"\s*:\s*(?:null|"[^"]*")\s*,\s*"url"\s*:\s*"([^"]+)"\s*\}|\{\s*"url"\s*:\s*"([^"]+)"\s*,\s*"revision"\s*:\s*(?:null|"[^"]*")\s*\}/g;
  const urls = [...sw.matchAll(entry)].map((match) => match[1] ?? match[2]);
  precacheCount = urls.length;
  if (precacheCount === 0) problems.push("sw.js precache list is empty or unreadable");
  for (const url of urls) {
    if (/mock|msw/i.test(url)) problems.push(`sw.js precaches a mock file: ${url}`);
  }
}

// 4. Report.
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;
console.log(`Precache entries in sw.js: ${precacheCount}`);
console.log("Bundle sizes (raw / gzip):");
let totalRaw = 0;
let totalGzip = 0;
for (const file of files.filter((f) => /\.(js|css|html)$/.test(f)).sort()) {
  const buffer = readFileSync(file);
  const gzip = gzipSync(buffer).length;
  totalRaw += buffer.length;
  totalGzip += gzip;
  console.log(`  ${rel(file).padEnd(40)} ${kb(buffer.length).padStart(10)} / ${kb(gzip).padStart(10)}`);
}
console.log(`  ${"total".padEnd(40)} ${kb(totalRaw).padStart(10)} / ${kb(totalGzip).padStart(10)}`);

if (problems.length > 0) {
  console.error("\ncheck-dist FAILED:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log("\ncheck-dist OK: no mock code, no MSW worker, no mock file in the precache.");

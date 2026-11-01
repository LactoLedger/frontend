/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// REQ-FUNC-AUTH.4: aggregate figures are business-sensitive, so no GET under /api/ may ever come from
// a Service Worker cache. Only the app shell is precached and navigations never match /api/.
describe("Service Worker never caches /api/ (REQ-FUNC-AUTH.4)", () => {
  const sw = readFileSync("src/sw.ts", "utf8");
  const vite = readFileSync("vite.config.ts", "utf8");

  it("sw.ts registers no runtime route or cache strategy, and denies /api/ on navigations", () => {
    expect(sw).toContain("denylist: [/^\\/api\\//]");
    expect(sw.match(/registerRoute\(/g)).toHaveLength(1);
    expect(sw).not.toMatch(/CacheFirst|StaleWhileRevalidate|NetworkFirst|CacheOnly|caches\.|runtimeCaching/);
  });

  it("vite.config.ts configures no runtimeCaching and precaches only static assets", () => {
    expect(vite).not.toMatch(/runtimeCaching/);
    expect(vite).toContain('globPatterns: ["**/*.{js,css,html,svg,png,ico,webmanifest}"]');
  });
});

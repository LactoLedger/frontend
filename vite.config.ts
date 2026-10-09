import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { loadEnv } from "vite";
import type { Plugin } from "vite";
import { configDefaults, defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

// public/mockServiceWorker.js is only for `npm run dev` with VITE_USE_MOCKS=true. Vite copies all of
// public/ into dist/, so this plugin deletes the MSW worker from every production build.
function dropMockWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "lactoledger-drop-mock-worker",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    async closeBundle() {
      await rm(join(outDir, "mockServiceWorker.js"), { force: true });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [
      react(),
      tailwindcss(),
      dropMockWorker(),
      VitePWA({
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.ts",
        // "prompt": auto-update would reload the page mid-entry and lose typed values.
        registerType: "prompt",
        // The Service Worker is tested with `vite build` + `vite preview`, not in dev.
        devOptions: { enabled: false },
        // MSW's worker is dev-only; keep it out of the precache.
        injectManifest: {
          // Icons and the favicon are precached so an offline install still shows them.
          globPatterns: ["**/*.{js,css,html,svg,png,ico,webmanifest}"],
          globIgnores: ["**/mockServiceWorker.js"],
        },
        manifest: {
          name: "LactoLedger",
          short_name: "LactoLedger",
          description:
            "Milk collection and Ledger app for Farmers and Collection Centers.",
          start_url: "/",
          display: "standalone",
          theme_color: "#0f6b5c",
          background_color: "#f7f7f5",
          // PLACEHOLDER icons (solid brand colour, made by scripts/make-placeholder-icons.mjs).
          // Owner replaces placeholder icons with final artwork (same file names and sizes).
          icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
      }),
    ],
    preview: {
      // Real Service Worker testing: forward /api to the stub (npm run stub:api).
      proxy: {
        "/api": {
          target: env.VITE_PREVIEW_API_TARGET || "http://localhost:8081",
          changeOrigin: true,
        },
      },
    },
    server: {
      // The backend has no CORS config yet, so dev requests go same-origin through this proxy.
      proxy: {
        "/api": {
          target: env.VITE_DEV_API_PROXY_TARGET || "http://localhost:8080",
          changeOrigin: true,
        },
      },
    },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      globals: false,
      exclude: [...configDefaults.exclude, "e2e/**"], // Playwright specs run with `npm run e2e`
      env: { VITE_API_BASE_URL: "http://api.test" }, // Node fetch needs an absolute URL
      restoreMocks: true,
      testTimeout: 15000, // UI tests share the CPU with the other test files
    },
  };
});

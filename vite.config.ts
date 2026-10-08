import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.ts",
        // "prompt": auto-update would reload the page mid-entry and lose typed values.
        registerType: "prompt",
        // The Service Worker is tested with `vite build` + `vite preview`, not in dev.
        devOptions: { enabled: false },
        // MSW's worker is dev-only; keep it out of the precache.
        injectManifest: { globIgnores: ["**/mockServiceWorker.js"] },
        manifest: {
          name: "LactoLedger",
          short_name: "LactoLedger",
          description:
            "Milk collection and Ledger app for Farmers and Collection Centers.",
          start_url: "/",
          display: "standalone",
          theme_color: "#0f6b5c",
          background_color: "#f7f7f5",
          // TODO(Stage 5): owner supplies 192x192 and 512x512 PNG icons (needed for the install prompt)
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
      env: { VITE_API_BASE_URL: "http://api.test" }, // Node fetch needs an absolute URL
      restoreMocks: true,
      testTimeout: 15000, // UI tests share the CPU with the other test files
    },
  };
});

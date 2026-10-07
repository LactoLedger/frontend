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
        registerType: "autoUpdate",
        // MSW's worker is dev-only; keep it out of the precache.
        workbox: { globIgnores: ["**/mockServiceWorker.js"] },
        manifest: {
          name: "LactoLedger",
          short_name: "LactoLedger",
          description:
            "Milk collection and Ledger app for Farmers and Collection Centers.",
          start_url: "/",
          display: "standalone",
          theme_color: "#0b5cad", // placeholder
          background_color: "#ffffff", // placeholder
          // TODO: add 192x192 and 512x512 PNG icons
        },
      }),
    ],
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
    },
  };
});

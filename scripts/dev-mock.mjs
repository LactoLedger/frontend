// Starts the Vite dev server in MOCK MODE on every OS: same as `VITE_USE_MOCKS=true npm run dev`
// (PowerShell and cmd cannot set an environment variable inline). Mock mode serves the MSW
// handlers from src/mocks in the browser: demo-admin / demo-staff, password "demo-password".
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const vite = join(root, "node_modules", "vite", "bin", "vite.js");
const child = spawn(process.execPath, [vite, ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, VITE_USE_MOCKS: "true" },
});
child.on("exit", (code) => process.exit(code ?? 0));

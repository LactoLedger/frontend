// Starts what the real-browser e2e tests need, on every OS (no inline VAR=value, no shell):
//   1. builds the app with VITE_API_BASE_URL empty (same-origin /api),
//   2. starts the stub API (port 8081, fake values only),
//   3. starts `vite preview` (port 4173), which forwards /api to the stub,
//   4. waits for both, then stays alive until it is stopped; stopping it stops both children.
// Playwright runs this as its `webServer` (see playwright.config.ts). Run by hand: node scripts/e2e-servers.mjs
import { spawn, spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const STUB_PORT = 8081
const PREVIEW_PORT = 4173
const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc')
const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')

const env = {
  ...process.env,
  VITE_API_BASE_URL: '', // explicit: same origin, so no CORS and the Service Worker sees /api
  VITE_USE_MOCKS: 'false',
  VITE_PREVIEW_API_TARGET: `http://localhost:${STUB_PORT}`,
  STUB_PORT: String(STUB_PORT),
}

function runOnce(label, args) {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' })
  if (result.status !== 0) {
    console.error(`[e2e-servers] ${label} failed`)
    process.exit(result.status ?? 1)
  }
}

console.log('[e2e-servers] building (type check + vite build)…')
runOnce('tsc', [tsc, '-b'])
runOnce('vite build', [vite, 'build'])

const children = []
function start(label, args) {
  const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' })
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`[e2e-servers] ${label} exited unexpectedly (${code})`)
      stop(1)
    }
  })
  children.push(child)
}

let stopping = false
function stop(code = 0) {
  stopping = true
  for (const child of children) child.kill()
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, () => stop(0))
process.on('exit', () => {
  for (const child of children) child.kill()
})

start('stub API', [join(root, 'scripts', 'stub-api.mjs')])
start('vite preview', [vite, 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', 'localhost'])

async function waitFor(url, label) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.status < 500) return
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  console.error(`[e2e-servers] ${label} did not start in time`)
  stop(1)
}

await waitFor(`http://localhost:${STUB_PORT}/__stub/stats`, 'stub API')
await waitFor(`http://localhost:${PREVIEW_PORT}/`, 'vite preview')
console.log(`[e2e-servers] ready: app http://localhost:${PREVIEW_PORT}, stub http://localhost:${STUB_PORT}`)

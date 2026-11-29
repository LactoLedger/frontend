import { defineConfig, devices } from '@playwright/test'

const CI = Boolean(process.env.CI)
const APP = 'http://localhost:4173' // build + vite preview + stub API (scripts/e2e-servers.mjs)
const MOCK = 'http://localhost:5174' // vite dev in MSW mock mode (scripts/dev-mock.mjs)
const MOCK_SHORT = 'http://localhost:5175' // same, with a 10 second mock session (role, portal and aggregator walkthrough expiry tests only)

// The stub API keeps state in memory and is shared by every `sw` test: one worker, tests in order.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  workers: 1,
  fullyParallel: false,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // Real Service Worker, real IndexedDB, Chromium.
      name: 'sw',
      testMatch: /sw\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: APP },
    },
    {
      // Touch targets, horizontal scroll and axe in a real layout engine. MSW mocks, no Service Worker needed.
      name: 'ui-audit',
      testMatch: /ui-audit\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: MOCK, serviceWorkers: 'allow' },
    },
    {
      // Staff/Admin role walkthrough against MSW mocks (no backend exists yet). Same baseURL as `ui-audit`.
      name: 'roles',
      testMatch: /role-walkthrough\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: MOCK, serviceWorkers: 'allow' },
    },
    {
      // Farmer Portal walkthrough against MSW mocks (no Farmer can log in on the real backend yet, TBD-20).
      // The time zone is fixed so a missing UTC conversion shows up as a 5.5 hour error.
      name: 'portal',
      testMatch: /portal-walkthrough\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: MOCK, serviceWorkers: 'allow', timezoneId: 'Asia/Colombo', locale: 'en-GB' },
    },
    {
      // Aggregator Management walkthrough against MSW mocks (no Aggregator can be provisioned yet, TBD-18).
      // The time zone is fixed so a missing UTC conversion shows up as a 5.5 hour error.
      name: 'aggregator',
      testMatch: /aggregator-walkthrough\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: MOCK, serviceWorkers: 'allow', timezoneId: 'Asia/Colombo', locale: 'en-GB' },
    },
  ],
  webServer: [
    {
      command: 'node scripts/e2e-servers.mjs',
      url: `${APP}/`,
      reuseExistingServer: !CI,
      timeout: 240_000,
      stdout: 'pipe',
    },
    {
      // --bypass-lock: Vite 8.4.0 refuses a second dev server for the same project.
      command: 'node scripts/dev-mock.mjs --port 5174 --strictPort --host localhost --bypass-lock',
      url: `${MOCK}/`,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      // Only for the session-expiry tests of project `roles`: a separate server so .env is never touched.
      // --bypass-lock: Vite 8.4.0 refuses a second dev server for the same project.
      command: 'node scripts/dev-mock.mjs --port 5175 --strictPort --host localhost --bypass-lock',
      url: `${MOCK_SHORT}/`,
      reuseExistingServer: !CI,
      timeout: 120_000,
      env: { VITE_MOCK_SESSION_SECONDS: '10' },
    },
  ],
})

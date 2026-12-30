import { defineConfig, devices } from '@playwright/test';

// A separate port so test runs never touch a dev server you have open on 3000.
// Override it with TEST_PORT to run two suites (for example correct and buggy) side by side.
const PORT = Number(process.env.TEST_PORT ?? 3100);
// `npm run test:buggy` runs the same suite against the app with every seeded bug on.
const BUGS = process.env.BUGS ?? (process.env.npm_lifecycle_event === 'test:buggy' ? 'all' : '');

export default defineConfig({
  testDir: './tests',
  // The app keeps all state in memory and tests reset it, so tests must run one at a time.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    testIdAttribute: 'data-testid',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'api', testDir: './tests/api' },
    { name: 'e2e', testDir: './tests/e2e', use: { ...devices['Desktop Chrome'] } },
    { name: 'a11y', testDir: './tests/a11y', use: { ...devices['Desktop Chrome'] } },
    // API-level, so no browser needed. Generous budgets: see tests/performance/spin.spec.ts.
    { name: 'performance', testDir: './tests/performance' },
    // Screenshot baselines are made on Linux (fonts differ per OS), so the visual project
    // only exists there: in CI and in the Playwright Docker image, not on Windows or macOS.
    ...(process.platform === 'linux'
      ? [
          {
            name: 'visual',
            testDir: './tests/visual',
            // A fixed viewport keeps the screenshots comparable between runs.
            use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
          },
        ]
      : []),
  ],
  webServer: {
    command: 'npm run start',
    url: `http://localhost:${PORT}/api/games`,
    env: { PORT: String(PORT), BUGS },
    // Never reuse: a leftover server could have a different set of bugs enabled.
    reuseExistingServer: false,
    timeout: 30_000,
  },
});

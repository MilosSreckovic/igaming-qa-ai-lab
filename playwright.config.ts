import { defineConfig, devices } from '@playwright/test';

// A separate port so test runs never touch a dev server you have open on 3000.
const PORT = 3100;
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

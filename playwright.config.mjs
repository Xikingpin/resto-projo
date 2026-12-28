import { defineConfig, devices } from '@playwright/test';

const backendUrl = 'http://127.0.0.1:5001';
const frontendUrl = 'http://127.0.0.1:5174';

export default defineConfig({
  testDir: './e2e',

  // Deliberately separate from Vitest's default test discovery.
  testMatch: '**/*.e2e.js',
  testIgnore: '**/fixtures/**',

  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,

  timeout: 30_000,

  expect: {
    timeout: 5_000,
  },

  reporter: [
    ['list'],
    [
      'html',
      {
        outputFolder: 'playwright-report',
        open: 'never',
      },
    ],
  ],

  outputDir: 'test-results',

  use: {
    baseURL: frontendUrl,

    // APIRequestContext does not automatically behave like browser fetch.
    // Identify direct API fixture requests as originating from the E2E UI.
    extraHTTPHeaders: {
      Origin: frontendUrl,
    },

    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        browserName: 'chromium',
      },
    },
  ],

  webServer: [
    {
      command: 'npm --prefix backend run start:e2e',
      url: `${backendUrl}/health`,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      command:
        'npm run dev -- --host 127.0.0.1 --port 5174 --strictPort',
      url: `${frontendUrl}/login`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        API_PROXY_TARGET: backendUrl,
      },
    },
  ],
});
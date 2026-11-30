import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir: './e2e', fullyParallel: false, use: { baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3100', trace: 'retain-on-failure' }, projects: [{name: 'chromium', use: {...devices['Desktop Chrome']}}], webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : { command: 'npm run dev -- --port 3100', url: 'http://127.0.0.1:3100', reuseExistingServer: false, timeout: 120000,
    // Isolated, deliberately non-live configuration for mocked browser tests.
    // Never use production Firebase/API credentials for this suite.
    env: { FIREBASE_AUTH_PROJECT_ID: 'e2e-fixture', FIREBASE_WEB_API_KEY: 'e2e-fixture',
      SESSION_SECRET: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      APP_ORIGIN: 'http://127.0.0.1:3100', RITNAVE_API_URL: 'https://api.example' }
  } });

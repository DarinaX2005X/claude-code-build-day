// Browser tests run against a fresh server on port 5399 without an API key (saved runs only).
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'test/e2e',
  timeout: 30000,
  retries: 0,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:5399' },
  webServer: {
    command: 'node server/index.js',
    url: 'http://127.0.0.1:5399/api/health',
    env: { PORT: '5399', ANTHROPIC_API_KEY: '' },
    reuseExistingServer: false,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } } },
  ],
});

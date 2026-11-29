import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against their own API (isolated SQLite DB) and their own Vite server,
// on ports that don't clash with `npm run dev` (5173) or the dev backend (3001).
const API_PORT = 3101;
const WEB_PORT = 5174;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : [['list'], ['html', { open: 'never' }]],
  timeout: 60000,
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node backend/scripts/e2e-server.js',
      url: `http://127.0.0.1:${API_PORT}/api/trades/health`,
      reuseExistingServer: false,
      timeout: 120000,
      env: { E2E_API_PORT: String(API_PORT) },
    },
    {
      command: `npx vite --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120000,
      env: { VITE_SERVER_URL: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});

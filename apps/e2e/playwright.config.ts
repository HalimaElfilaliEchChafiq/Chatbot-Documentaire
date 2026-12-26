import { defineConfig } from '@playwright/test';

const channel = process.env.E2E_CHANNEL;
// The component checks use the built Storybook. The journeys do not need it.
const journeysOnly = process.argv.includes('--project=journeys');

/** Runs against a started stack: `docker compose up`, then `pnpm e2e`. */
export default defineConfig({
  testDir: './tests',
  // An answer from a language model on a laptop processor takes a while.
  timeout: 240_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  workers: 2,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_URL ?? 'http://localhost:3100',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    channel,
  },
  projects: [
    { name: 'journeys', testMatch: 'journeys/*.spec.ts' },
    {
      name: 'components',
      testMatch: 'components/*.spec.ts',
      use: { baseURL: 'http://127.0.0.1:6106' },
    },
  ],
  webServer: journeysOnly
    ? undefined
    : {
        command: 'node serve-storybook.mjs',
        url: 'http://127.0.0.1:6106/index.json',
        reuseExistingServer: true,
      },
});

import { defineConfig } from '@playwright/test';

/**
 * Smoke tests on the development server, port 3111, over a made-up board (e2e/local/seed.mts): sixteen coins with trades
 * and prices in .tmp/demo-e2e. No chain is asked, so the tests see the same site every time.
 * E2E_BASE_URL runs the same tests against a server that is already up.
 */
const base = process.env.E2E_BASE_URL;
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  outputDir: '.tmp/test-results',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: base ?? 'http://localhost:3111', viewport: { width: 1440, height: 900 } },
  webServer: base ? undefined : {
    command: 'pnpm exec tsx e2e/local/seed.mts .tmp/demo-e2e && pnpm exec next dev -p 3111', url: 'http://localhost:3111', timeout: 180_000, reuseExistingServer: true,
    env: { PLANCK_PGDATA: '.tmp/demo-e2e/pg', PLANCK_IPFS_DIR: '.tmp/demo-e2e/ipfs', PLANCK_DEMO: '.tmp/demo-e2e/markets.json', NEXT_DIST_DIR: '.next-e2e' },
  },
});

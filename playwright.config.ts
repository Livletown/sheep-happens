import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

const landscape = { width: 915, height: 412 }; // typical Android phone, landscape (CSS px)

// Playwright's bundled Firefox build fails to start on some Windows machines (SxS "mozglue" error).
// Set PW_FIREFOX_CHANNEL=moz-firefox to drive the locally installed stable Firefox via WebDriver BiDi.
// CI (Linux) uses the bundled Playwright Firefox. On a local Windows machine with Firefox installed,
// the installed Firefox is used by default (override with PW_FIREFOX_CHANNEL=bundled).
const envChannel = process.env.PW_FIREFOX_CHANNEL;
const autoLocal = !envChannel && !process.env.CI && process.platform === 'win32' && existsSync('C:/Program Files/Mozilla Firefox/firefox.exe');
const firefoxChannel = envChannel && envChannel !== 'bundled' ? { channel: envChannel } : autoLocal ? { channel: 'moz-firefox' } : {};

export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results/artifacts',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    viewport: landscape,
    hasTouch: true,
    deviceScaleFactor: 1,
  },
  webServer: {
    command: 'node serve.mjs',
    url: 'http://localhost:4173/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  projects: [
    { name: 'chromium', testMatch: /e2e\/.*\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: landscape, hasTouch: true, deviceScaleFactor: 1 } },
    { name: 'firefox', testMatch: /e2e\/.*\.spec\.ts/, use: { ...devices['Desktop Firefox'], ...firefoxChannel, viewport: landscape, hasTouch: true, deviceScaleFactor: 1 } },
    { name: 'perf', testMatch: /perf\/.*\.spec\.ts/, timeout: 240_000, use: { ...devices['Desktop Chrome'], viewport: landscape, hasTouch: true, deviceScaleFactor: 2 } },
  ],
});

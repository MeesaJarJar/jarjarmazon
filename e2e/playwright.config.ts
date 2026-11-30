import { defineConfig } from '@playwright/test';

export const CHROME_EXECUTABLE =
  'C:\\Users\\meesa\\AppData\\Local\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe';

export default defineConfig({
  testDir: '.',
  testMatch: /\.spec\.ts$/,
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  outputDir: '../test-results',
  use: {
    headless: false,
    launchOptions: {
      executablePath: CHROME_EXECUTABLE,
    },
  },
});

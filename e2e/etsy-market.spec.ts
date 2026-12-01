import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { chromium } from 'playwright-core';
import { CHROME_EXECUTABLE } from './playwright.config';

const CARD_SELECTOR = 'div.v2-listing-card[data-listing-id]';
const DIST_DIR = fileURLToPath(new URL('../dist', import.meta.url));
const PROFILE_DIR = fileURLToPath(new URL('./.playwright-etsy-market-profile', import.meta.url));
const ARTIFACTS_DIR = fileURLToPath(new URL('./artifacts', import.meta.url));
const SCREENSHOT_PATH = join(ARTIFACTS_DIR, 'etsy-market.png');
const MARKET_HTML = readFileSync(
  new URL('./fixtures/etsy-market.html', import.meta.url),
  'utf8',
);

test('JarJarMazon adapts to Etsy market pages', async () => {
  test.setTimeout(60_000);

  if (!existsSync(join(DIST_DIR, 'content.js')) || !existsSync(join(DIST_DIR, 'manifest.json'))) {
    throw new Error('Build output missing. Run `npm run build` before the E2E test.');
  }
  if (!existsSync(CHROME_EXECUTABLE)) {
    throw new Error(`Chrome executable not found: ${CHROME_EXECUTABLE}`);
  }

  rmSync(PROFILE_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  mkdirSync(PROFILE_DIR, { recursive: true });
  mkdirSync(ARTIFACTS_DIR, { recursive: true });

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    executablePath: CHROME_EXECUTABLE,
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: [
      `--disable-extensions-except=${DIST_DIR}`,
      `--load-extension=${DIST_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  try {
    await context.route('https://i.etsystatic.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#9c7a5b"/></svg>',
      });
    });

    await context.route('https://www.etsy.com/**', async (route) => {
      if (route.request().resourceType() === 'document') {
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: MARKET_HTML,
        });
      } else {
        await route.abort();
      }
    });

    const page = context.pages()[0] ?? (await context.newPage());

    await page.goto(
      'https://www.etsy.com/market/realgar_crystals?ref=pagination&page=2',
      { waitUntil: 'domcontentloaded' },
    );
    await expect(page.locator('#jjm-bar')).toBeVisible({ timeout: 20_000 });
    await page
      .locator('.jjm-more')
      .evaluate((el) => {
        (el as HTMLDetailsElement).open = true;
      });

    const cards = page.locator(CARD_SELECTOR);
    const visibleCards = page.locator(`${CARD_SELECTOR}:visible`);
    const discount = page.locator('#jjm-has-coupon');
    const titleFilter = page.locator('#jjm-title');
    const sortSelect = page.locator('#jjm-sort');
    const scanStatus = page.locator('.jjm-results-status');

    await expect(page.locator('#jjm-count')).toHaveText('2 of 4 results have discounts');
    await expect(cards).toHaveCount(4);

    // "Ad from Etsy seller" market ads are hidden like search-page ads.
    await expect(visibleCards).toHaveCount(3);

    // Market cards use h2 titles, not the search page's h3.
    await expect(cards.first().locator('h2')).toHaveText('Gem Red Crocoite Crystals on Matrix');
    await titleFilter.fill('white');
    await expect(visibleCards).toHaveCount(1);
    await titleFilter.fill('');
    await expect(visibleCards).toHaveCount(3);

    // The #search-results fallback grid is sortable (CSS order, not DOM moves).
    await sortSelect.selectOption('price-asc');
    await expect(
      page.locator('#search-results > li', { hasText: 'MASSIVE Sugar Quartz Geodes' }),
    ).toHaveCSS('order', '1');
    await expect(
      page.locator('#search-results > li', { hasText: 'Gem Red Crocoite Crystals' }),
    ).toHaveCSS('order', '4');
    await sortSelect.selectOption('default');

    await discount.check();
    await expect(visibleCards).toHaveCount(1);

    // Scanning reuses the market cards and shows real titles, not listing ids.
    await page.locator('#jjm-pages').fill('1');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 1 discounted product', {
      timeout: 20_000,
    });
    await expect(page.locator('.jjm-hit-title').first()).toHaveText(
      'MASSIVE Sugar Quartz Geodes (4.8kg)',
    );

    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });
    expect(existsSync(SCREENSHOT_PATH)).toBe(true);
  } finally {
    await context.close();
    rmSync(PROFILE_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

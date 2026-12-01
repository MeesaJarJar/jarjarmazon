import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { chromium } from 'playwright-core';
import { CHROME_EXECUTABLE } from './playwright.config';

const CARD_SELECTOR = 'li.s-card[data-listingid]:not(#ebay-placeholder)';
const DIST_DIR = fileURLToPath(new URL('../dist', import.meta.url));
const PROFILE_DIR = fileURLToPath(new URL('./.playwright-ebay-profile', import.meta.url));
const ARTIFACTS_DIR = fileURLToPath(new URL('./artifacts', import.meta.url));
const SCREENSHOT_PATH = join(ARTIFACTS_DIR, 'ebay-filter.png');
const SERP_HTML = readFileSync(new URL('./fixtures/ebay-serp.html', import.meta.url), 'utf8');
const LISTING_HTML = readFileSync(
  new URL('./fixtures/ebay-listing.html', import.meta.url),
  'utf8',
);

test('JarJarMazon adapts to eBay search', async () => {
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
    await context.route('https://i.ebayimg.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#24343f"/><stop offset="1" stop-color="#7d9aa8"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/></svg>',
      });
    });

    await context.route('https://www.ebay.com/**', async (route) => {
      const requested = new URL(route.request().url());

      if (requested.pathname.startsWith('/itm/')) {
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: LISTING_HTML,
        });
        return;
      }

      if (route.request().resourceType() === 'document') {
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: SERP_HTML,
        });
      } else {
        await route.abort();
      }
    });

    const page = context.pages()[0] ?? (await context.newPage());

    await page.goto('https://www.ebay.com/sch/i.html?_nkw=septarian', {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.locator('#jjm-bar')).toBeVisible({ timeout: 20_000 });
    await page
      .locator('.jjm-more')
      .evaluate((el) => {
        (el as HTMLDetailsElement).open = true;
      });

    const cards = page.locator(CARD_SELECTOR);
    const visibleCards = page.locator(`${CARD_SELECTOR}:visible`);
    const discount = page.locator('#jjm-has-coupon');
    const showSponsored = page.locator('#jjm-show-sponsored');
    const titleFilter = page.locator('#jjm-title');
    const minDiscount = page.locator('#jjm-min-discount');
    const minRatings = page.locator('#jjm-min-ratings');
    const hideSeen = page.locator('#jjm-hide-seen');
    const scanStatus = page.locator('.jjm-results-status');

    await expect(page.locator('#jjm-bar')).toContainText('Only discounted');
    await expect(page.locator('#jjm-count')).toHaveText('2 of 4 results have discounts');
    await expect(cards).toHaveCount(4);

    // Sponsored hidden by default.
    await expect(visibleCards).toHaveCount(3);

    // Discount filter excludes the sponsored sale item while ads are hidden.
    await discount.check();
    await expect(visibleCards).toHaveCount(1);

    await showSponsored.check();
    await expect(visibleCards).toHaveCount(2);

    // Pipelines: title list and minimum discount.
    await discount.uncheck();
    await titleFilter.fill('natural|egg');
    await expect(visibleCards).toHaveCount(2);
    await titleFilter.fill('');

    await minDiscount.fill('40');
    await expect(visibleCards).toHaveCount(1);
    await minDiscount.fill('');

    // Ratings are supported on eBay.
    await minRatings.fill('80');
    await expect(visibleCards).toHaveCount(2);
    await minRatings.fill('');

    // Discounted scan wording.
    await discount.check();
    await page.locator('#jjm-pages').fill('1');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 2 discounted products', {
      timeout: 20_000,
    });

    // Hide seen re-filters the existing scan, and a rescan excludes those items.
    await hideSeen.check();
    await expect(page.locator('.jjm-hit')).toHaveCount(0);
    await expect(scanStatus).toHaveText('1 page · 0 discounted products');
    await hideSeen.uncheck();
    await expect(page.locator('.jjm-hit')).toHaveCount(2);

    await hideSeen.check();
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 0 discounted products', {
      timeout: 20_000,
    });
    await hideSeen.uncheck();
    await page.locator('#jjm-scan').click();
    await expect(page.locator('.jjm-hit')).toHaveCount(2, { timeout: 20_000 });

    // Both discounted cards resolve their (lazy) images into the panel.
    await expect(page.locator('.jjm-hit--ebay.jjm-hit--image')).toHaveCount(2);

    const firstCard = page.locator('.jjm-hit--ebay').first();
    await expect(firstCard.locator('.jjm-hit-thumb')).toHaveCount(0);
    await firstCard.hover();
    await expect(firstCard.locator('.jjm-hit-thumb')).toHaveCount(3);

    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });
    expect(existsSync(SCREENSHOT_PATH)).toBe(true);
  } finally {
    await context.close();
    rmSync(PROFILE_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

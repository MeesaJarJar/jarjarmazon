import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { chromium } from 'playwright-core';
import { CHROME_EXECUTABLE } from './playwright.config';

const DIST_DIR = fileURLToPath(new URL('../dist', import.meta.url));
const ARTIFACTS_DIR = fileURLToPath(new URL('./artifacts', import.meta.url));

interface StoreFixture {
  name: string;
  searchUrl: string;
  hostGlob: string;
  imageGlob: string;
  fixture: string;
  cardSelector: string;
}

const STORES: StoreFixture[] = [
  {
    name: 'walmart',
    searchUrl: 'https://www.walmart.com/search?q=septarian',
    hostGlob: 'https://www.walmart.com/**',
    imageGlob: 'https://i5.walmartimages.com/**',
    fixture: 'walmart-serp.html',
    cardSelector: 'div[data-item-id][data-test-id="gpt-main"]',
  },
  {
    name: 'target',
    searchUrl: 'https://www.target.com/s?searchTerm=septarian',
    hostGlob: 'https://www.target.com/**',
    imageGlob: 'https://target.scene7.com/**',
    fixture: 'target-serp.html',
    cardSelector: '[data-product-listing]',
  },
  {
    name: 'microcenter',
    searchUrl: 'https://www.microcenter.com/search/search_results.aspx?Ntt=septarian',
    hostGlob: 'https://www.microcenter.com/**',
    imageGlob: 'https://productimages.microcenter.com/**',
    fixture: 'microcenter-serp.html',
    cardSelector: 'li.product_wrapper',
  },
];

for (const store of STORES) {
  test(`JarJarMazon adapts to ${store.name}`, async () => {
    test.setTimeout(60_000);

    if (!existsSync(join(DIST_DIR, 'content.js'))) {
      throw new Error('Build output missing. Run `npm run build` before the E2E test.');
    }
    if (!existsSync(CHROME_EXECUTABLE)) {
      throw new Error(`Chrome executable not found: ${CHROME_EXECUTABLE}`);
    }

    const profileDir = fileURLToPath(
      new URL(`./.playwright-store-${store.name}`, import.meta.url),
    );
    const screenshotPath = join(ARTIFACTS_DIR, `${store.name}-filter.png`);
    const html = readFileSync(new URL(`./fixtures/${store.fixture}`, import.meta.url), 'utf8');

    rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    mkdirSync(profileDir, { recursive: true });
    mkdirSync(ARTIFACTS_DIR, { recursive: true });

    const context = await chromium.launchPersistentContext(profileDir, {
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
      await context.route(store.imageGlob, async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a3a4a"/><stop offset="1" stop-color="#8aa6b8"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/></svg>',
        });
      });

      await context.route(store.hostGlob, async (route) => {
        if (route.request().resourceType() === 'document') {
          await route.fulfill({
            status: 200,
            contentType: 'text/html; charset=utf-8',
            body: html,
          });
        } else {
          await route.abort();
        }
      });

      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(store.searchUrl, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#jjm-bar')).toBeVisible({ timeout: 20_000 });
    await page
      .locator('.jjm-more')
      .evaluate((el) => {
        (el as HTMLDetailsElement).open = true;
      });

      const cards = page.locator(store.cardSelector);
      const visibleCards = page.locator(`${store.cardSelector}:visible`);
      const discount = page.locator('#jjm-has-coupon');
      const showSponsored = page.locator('#jjm-show-sponsored');
      const minDiscount = page.locator('#jjm-min-discount');
      const scanStatus = page.locator('.jjm-results-status');

      await expect(page.locator('#jjm-bar')).toContainText('Only discounted');
      await expect(page.locator('#jjm-count')).toHaveText('2 of 4 results have discounts');
      await expect(cards).toHaveCount(4);
      await expect(visibleCards).toHaveCount(3);

      await discount.check();
      await expect(visibleCards).toHaveCount(1);
      await showSponsored.check();
      await expect(visibleCards).toHaveCount(2);

      await minDiscount.fill('22');
      await expect(visibleCards).toHaveCount(1);
      await minDiscount.fill('');
      await expect(visibleCards).toHaveCount(2);

      await page.locator('#jjm-pages').fill('1');
      await page.locator('#jjm-scan').click();
      await expect(scanStatus).toHaveText('1 page · 2 discounted products', {
        timeout: 20_000,
      });

      await page.screenshot({ path: screenshotPath, fullPage: true });
      expect(existsSync(screenshotPath)).toBe(true);
    } finally {
      await context.close();
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
}

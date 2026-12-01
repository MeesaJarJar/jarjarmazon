import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { chromium } from 'playwright-core';
import { CHROME_EXECUTABLE } from './playwright.config';

const CARD_SELECTOR = 'div[data-component-type="s-search-result"][data-asin]';
const DIST_DIR = fileURLToPath(new URL('../dist', import.meta.url));
const PROFILE_DIR = fileURLToPath(new URL('./.playwright-profile', import.meta.url));
const ARTIFACTS_DIR = fileURLToPath(new URL('./artifacts', import.meta.url));
const SCREENSHOT_PATH = join(ARTIFACTS_DIR, 'after-filter.png');
const SERP_HTML = readFileSync(new URL('./fixtures/serp.html', import.meta.url), 'utf8');
const SERP_PAGE2_HTML = readFileSync(new URL('./fixtures/serp-2.html', import.meta.url), 'utf8');

test('JarJarMazon filters, persists, and scans', async () => {
  test.setTimeout(90_000);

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
    await context.route('https://m.media-amazon.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1f3a5f"/><stop offset="1" stop-color="#7aa6c2"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/></svg>',
      });
    });

    await context.route('https://www.amazon.com/**', async (route) => {
      const request = route.request();
      const requested = new URL(request.url());

      if (requested.searchParams.get('page') === '2') {
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: SERP_PAGE2_HTML,
        });
        return;
      }

      if (request.resourceType() === 'document') {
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

    await page.goto('https://www.amazon.com/s?k=usb+cable', {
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
    const couponCheckbox = page.locator('#jjm-has-coupon');
    const onSale = page.locator('#jjm-on-sale');
    const showSponsored = page.locator('#jjm-show-sponsored');
    const hideSeen = page.locator('#jjm-hide-seen');
    const sortSelect = page.locator('#jjm-sort');
    const counter = page.locator('#jjm-count');
    const carousel = page.locator('#jjm-fixture-carousel');
    const brands = page.locator('#jjm-fixture-brands');
    const wideAd = page.locator('#jjm-fixture-wide-ad');
    const sponsoredCard = page.locator(`${CARD_SELECTOR}[data-asin="B0JJMCOUP03"]`);
    const saleCard = page.locator(`${CARD_SELECTOR}[data-asin="B0JJMCOUP01"]`);
    const plainCard = page.locator(`${CARD_SELECTOR}[data-asin="B0JJMPLAIN1"]`);
    const brandFilter = page.locator('#jjm-brand');
    const titleFilter = page.locator('#jjm-title');
    const excludeFilter = page.locator('#jjm-exclude');
    const minRatings = page.locator('#jjm-min-ratings');
    const minStars = page.locator('#jjm-min-stars');
    const priceMax = page.locator('#jjm-price-max');
    const minDiscount = page.locator('#jjm-min-discount');
    const scanStatus = page.locator('.jjm-results-status');

    // Defaults: sponsored products hidden.
    await expect(cards).toHaveCount(7);
    await expect(showSponsored).not.toBeChecked();
    await expect(couponCheckbox).not.toBeChecked();
    await expect(page.locator('#jjm-weight-min')).toBeDisabled();
    await expect(page.locator('#jjm-hide-sellers')).toBeDisabled();
    await expect(counter).toHaveText('3 of 9 results have coupons');
    await expect(page.locator('#jjm-bar')).toContainText('Has coupon');
    await expect(onSale).toBeVisible();
    await expect(visibleCards).toHaveCount(6);
    await expect(sponsoredCard).toBeHidden();
    await expect(brands).toBeHidden();
    await expect(wideAd).toBeHidden();
    await expect(carousel).toBeHidden();

    // Amazon distinguishes coupons from ordinary sale prices.
    await onSale.check();
    await expect(saleCard).toBeVisible();
    await expect(plainCard).toBeHidden();
    await onSale.uncheck();
    await expect(plainCard).toBeVisible();

    // Coupon filter with sponsored still off.
    await couponCheckbox.check();
    await expect(visibleCards).toHaveCount(2);
    await expect(carousel).toBeHidden();

    // Show sponsored adds the sponsored coupon card and the ad blocks.
    await showSponsored.check();
    await expect(visibleCards).toHaveCount(3);
    await expect(sponsoredCard).toBeVisible();
    await expect(brands).toBeVisible();
    await expect(wideAd).toBeVisible();
    await expect(carousel).toBeHidden(); // coupon filter: carousel has no coupons

    // Coupon off keeps sponsored content visible.
    await couponCheckbox.uncheck();
    await expect(visibleCards).toHaveCount(7);
    await expect(carousel).toBeVisible();

    // Sponsored off hides it all again.
    await showSponsored.uncheck();
    await expect(visibleCards).toHaveCount(6);
    await expect(carousel).toBeHidden();
    await expect(brands).toBeHidden();
    await expect(wideAd).toBeHidden();

    // Reset returns to defaults: sponsored off.
    await page.locator('#jjm-reset').click();
    await expect(showSponsored).not.toBeChecked();
    await expect(visibleCards).toHaveCount(6);

    // Attribute post-filters (sponsored on for the full matrix).
    await showSponsored.check();
    await expect(visibleCards).toHaveCount(7);

    await brandFilter.fill('anker');
    await expect(visibleCards).toHaveCount(2);
    await expect(brandFilter).toHaveClass(/jjm-input--active/);
    await brandFilter.fill('');
    await expect(visibleCards).toHaveCount(7);
    await expect(brandFilter).not.toHaveClass(/jjm-input--active/);

    await titleFilter.fill('hub');
    await expect(visibleCards).toHaveCount(1);
    await titleFilter.fill('hub|speaker');
    await expect(visibleCards).toHaveCount(2);
    await titleFilter.fill('');
    await expect(visibleCards).toHaveCount(7);

    await minRatings.fill('80');
    await expect(visibleCards).toHaveCount(1);
    await minRatings.fill('');
    await expect(visibleCards).toHaveCount(7);

    await minStars.fill('4.6');
    await expect(visibleCards).toHaveCount(2);
    await minStars.fill('');
    await expect(visibleCards).toHaveCount(7);

    await priceMax.fill('10');
    await expect(visibleCards).toHaveCount(1);
    await priceMax.fill('');
    await expect(visibleCards).toHaveCount(7);

    await minDiscount.fill('30');
    await expect(visibleCards).toHaveCount(2);
    await minDiscount.fill('');
    await expect(visibleCards).toHaveCount(7);

    await excludeFilter.fill('sabrent|jbl');
    await expect(visibleCards).toHaveCount(5);
    await excludeFilter.fill('');
    await expect(visibleCards).toHaveCount(7);

    // Reset clears attribute filters and restores the sponsored default.
    await brandFilter.fill('anker');
    await expect(visibleCards).toHaveCount(2);
    await page.locator('#jjm-reset').click();
    await expect(brandFilter).toHaveValue('');
    await expect(showSponsored).not.toBeChecked();
    await expect(visibleCards).toHaveCount(6);

    // Coupon-only multi-page scan.
    await showSponsored.check();
    await couponCheckbox.check();
    await page.locator('#jjm-pages').fill('2');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('2 pages · 4 coupon products', { timeout: 20_000 });
    await expect(page.locator('.jjm-hit')).toHaveCount(4);
    await expect(
      page.locator('.jjm-hit-title', { hasText: 'Sabrent USB 3.0 Hub, 7 Port' }),
    ).toHaveCount(1);
    await expect(
      page.locator('.jjm-hit-title', { hasText: 'Anker USB-C to USB-C Cable, 6 ft' }),
    ).toHaveCount(1);

    // Scan honors "Show sponsored": off drops the sponsored coupon card.
    await showSponsored.uncheck();
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('2 pages · 3 coupon products', { timeout: 20_000 });
    await expect(page.locator('.jjm-hit')).toHaveCount(3);
    await showSponsored.check();

    // Filter-driven scan: brand only, coupons off.
    await couponCheckbox.uncheck();
    await brandFilter.fill('sabrent');
    await page.locator('#jjm-pages').fill('1');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 1 product', { timeout: 20_000 });
    await expect(page.locator('.jjm-hit')).toHaveCount(1);
    await page.locator('#jjm-reset').click();
    await expect(visibleCards).toHaveCount(6);

    // Coupons off: a non-coupon product matching the brand still appears.
    await showSponsored.check();
    await brandFilter.fill('amazon basics');
    await page.locator('#jjm-pages').fill('1');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 1 product', { timeout: 20_000 });
    await expect(page.locator('.jjm-hit')).toHaveCount(1);
    await expect(page.locator('.jjm-hit-coupon')).toHaveCount(0);
    await page.locator('#jjm-reset').click();
    await expect(visibleCards).toHaveCount(6);

    // Price + ratings, coupons off, two pages.
    await showSponsored.check();
    await page.locator('#jjm-pages').fill('2');
    await priceMax.fill('50');
    await minRatings.fill('50');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('2 pages · 3 products', { timeout: 20_000 });
    await expect(page.locator('.jjm-hit')).toHaveCount(3);
    await page.locator('#jjm-reset').click();
    await expect(visibleCards).toHaveCount(6);

    // Filters persist across a reload.
    await showSponsored.check();
    await brandFilter.fill('anker');
    await expect(visibleCards).toHaveCount(2);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#jjm-bar')).toBeVisible({ timeout: 20_000 });
    await page
      .locator('.jjm-more')
      .evaluate((el) => {
        (el as HTMLDetailsElement).open = true;
      });
    await expect(page.locator('#jjm-brand')).toHaveValue('anker');
    await expect(page.locator('#jjm-show-sponsored')).toBeChecked();
    await expect(page.locator(`${CARD_SELECTOR}:visible`)).toHaveCount(2);
    await page.locator('#jjm-reset').click();
    await expect(page.locator(`${CARD_SELECTOR}:visible`)).toHaveCount(6);

    // Seen memory: after the reload every card is known from a previous visit.
    await showSponsored.check();
    await expect(visibleCards).toHaveCount(7);
    await hideSeen.check();
    await expect(visibleCards).toHaveCount(0);
    await hideSeen.uncheck();
    await expect(visibleCards).toHaveCount(7);

    // Scan badges show Seen before / Lowest seen; Clear history resets them.
    await couponCheckbox.check();
    await page.locator('#jjm-pages').fill('1');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 3 coupon products', { timeout: 20_000 });
    await expect(page.locator('.jjm-hit-status.is-seen')).toHaveCount(3);
    await expect(page.locator('.jjm-hit-lowest')).toHaveCount(3);

    // Bar-level "Clear seen" also resets badges immediately.
    await page.locator('#jjm-clear-seen').click();
    await expect(page.locator('.jjm-hit-status.is-new')).toHaveCount(3);

    await page.locator('.jjm-results-clear').click();
    await expect(scanStatus).toHaveText('History cleared');
    await expect(page.locator('.jjm-hit-status.is-new')).toHaveCount(3);

    // Price filters use the coupon-adjusted price.
    await couponCheckbox.uncheck();
    await priceMax.fill('9');
    await expect(visibleCards).toHaveCount(1);
    await priceMax.fill('');
    await expect(visibleCards).toHaveCount(7);

    // Effective-price sorting changes the on-page order...
    await sortSelect.selectOption('price-asc');
    await expect
      .poll(() =>
        page
          .locator(`${CARD_SELECTOR}[data-asin="B0JJMCOUP01"]`)
          .evaluate((el) => el.style.order),
      )
      .toBe('1');
    await sortSelect.selectOption('default');

    // ...and the scan panel order.
    await sortSelect.selectOption('price-asc');
    await page.locator('#jjm-scan').click();
    await expect(page.locator('.jjm-hit-title').first()).toHaveText(/Anker USB-C/);
    await sortSelect.selectOption('default');
    await page.locator('#jjm-reset').click();
    await expect(visibleCards).toHaveCount(6);

    // Final view: coupon filter on, sponsored on, one page.
    await showSponsored.check();
    await couponCheckbox.check();
    await page.locator('#jjm-pages').fill('1');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 3 coupon products', { timeout: 20_000 });
    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });

    expect(existsSync(SCREENSHOT_PATH)).toBe(true);

    // A sale-only scan excludes the non-sale cards.
    await page.locator('#jjm-reset').click();
    await page.locator('#jjm-pages').fill('1');
    await onSale.check();
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 1 sale product', { timeout: 20_000 });
    await expect(page.locator('.jjm-hit')).toHaveCount(1);
    await expect(page.locator('.jjm-hit-title').first()).toHaveText(/Anker USB-C/);
  } finally {
    await context.close();
    rmSync(PROFILE_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

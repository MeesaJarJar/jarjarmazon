import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { chromium } from 'playwright-core';
import { CHROME_EXECUTABLE } from './playwright.config';

const CARD_SELECTOR = 'div.v2-listing-card[data-listing-id]';
const DIST_DIR = fileURLToPath(new URL('../dist', import.meta.url));
const PROFILE_DIR = fileURLToPath(new URL('./.playwright-etsy-profile', import.meta.url));
const ARTIFACTS_DIR = fileURLToPath(new URL('./artifacts', import.meta.url));
const SCREENSHOT_PATH = join(ARTIFACTS_DIR, 'etsy-filter.png');
const LIGHTBOX_SCREENSHOT_PATH = join(ARTIFACTS_DIR, 'etsy-lightbox.png');
const SERP_HTML = readFileSync(new URL('./fixtures/etsy-serp.html', import.meta.url), 'utf8');
const LISTING_HTML = readFileSync(
  new URL('./fixtures/etsy-listing.html', import.meta.url),
  'utf8',
);

test('JarJarMazon adapts to Etsy search', async () => {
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
    await context.route('https://v.etsystatic.com/**', async (route) => {
      await route.abort();
    });

    await context.route('https://i.etsystatic.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a3b2f"/><stop offset="1" stop-color="#c9a66b"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/></svg>',
      });
    });

    await context.route('https://www.etsy.com/**', async (route) => {
      const requested = new URL(route.request().url());

      if (requested.pathname.startsWith('/listing/')) {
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

    await page.goto('https://www.etsy.com/search?q=guitar+strings', {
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
    const sortSelect = page.locator('#jjm-sort');
    const scanStatus = page.locator('.jjm-results-status');

    // Site-adapted UI: discount wording, ratings unavailable.
    await expect(page.locator('#jjm-bar')).toContainText('Only discounted');
    await expect(page.locator('#jjm-count')).toHaveText('3 of 6 results have discounts');
    await expect(page.locator('#jjm-min-ratings')).toBeDisabled();
    await expect(page.locator('#jjm-min-stars')).toBeDisabled();
    await expect(page.locator('#jjm-weight-min')).toBeEnabled();
    await expect(page.locator('#jjm-show-sponsored')).not.toBeChecked();

    await expect(cards).toHaveCount(6);

    // Dark mode is on by default and themes Etsy plus the scan panel.
    const darkMode = page.locator('#jjm-dark');
    await expect(darkMode).toBeChecked();
    await expect(page.locator('html')).toHaveClass(/jjm-dark-etsy/);
    await expect
      .poll(() => page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe('rgb(16, 16, 16)');
    await expect
      .poll(() =>
        page.locator('#jjm-results').evaluate((el) => getComputedStyle(el).backgroundColor),
      )
      .toBe('rgb(27, 27, 27)');
    await expect
      .poll(() =>
        page
          .locator('[data-results-grid-container] img')
          .first()
          .evaluate((el) => getComputedStyle(el).filter),
      )
      .toBe('none');

    // Sponsored listings hidden by default.
    await expect(visibleCards).toHaveCount(5);

    // Discount filter only keeps sale listings, still excluding the ad.
    await discount.check();
    await expect(visibleCards).toHaveCount(2);

    await showSponsored.check();
    await expect(visibleCards).toHaveCount(3);

    // Pipe-delimited title includes.
    await discount.uncheck();
    await titleFilter.fill('bracelet|bass');
    await expect(visibleCards).toHaveCount(4);
    await titleFilter.fill('');
    await expect(visibleCards).toHaveCount(6);

    // Minimum discount: only the 50% listing survives, and the field is marked.
    await minDiscount.fill('40');
    await expect(minDiscount).toHaveClass(/jjm-input--active/);
    await expect(visibleCards).toHaveCount(1);
    await minDiscount.fill('');
    await expect(minDiscount).not.toHaveClass(/jjm-input--active/);
    await expect(visibleCards).toHaveCount(6);

    // Weight: only the 4.8kg and 800g–1.2kg listings clear a 1kg minimum.
    const weightMin = page.locator('#jjm-weight-min');
    await weightMin.fill('1');
    await expect(weightMin).toHaveClass(/jjm-input--active/);
    await expect(visibleCards).toHaveCount(2);
    await weightMin.fill('');
    await expect(visibleCards).toHaveCount(6);

    // Hide sellers: MoonliDesigns and SilverStudio disappear.
    const hideSellers = page.locator('#jjm-hide-sellers');
    await expect(hideSellers).toBeEnabled();
    await hideSellers.fill('moonlidesigns|silverstudio');
    await expect(hideSellers).toHaveClass(/jjm-input--active/);
    await expect(visibleCards).toHaveCount(4);
    await hideSellers.fill('');
    await expect(visibleCards).toHaveCount(6);

    // Scan panel sorts by effective price across all listings.
    await sortSelect.selectOption('price-asc');
    await page.locator('#jjm-pages').fill('1');
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 6 products', { timeout: 20_000 });
    await expect(page.locator('.jjm-hit-title').first()).toHaveText(/Mother of Pearl/);
    await expect
      .poll(() =>
        page
          .locator('.jjm-hit-title')
          .first()
          .evaluate((el) => getComputedStyle(el).color),
      )
      .toBe('rgb(240, 237, 233)');

    // Column choice controls the results grid and survives a reload.
    const columns = page.locator('.jjm-results-columns');
    await columns.selectOption('3');
    await expect(columns).toHaveValue('3');
    await expect
      .poll(async () =>
        page
          .locator('.jjm-hits')
          .evaluate(
            (el) =>
              getComputedStyle(el).gridTemplateColumns.split(/\s+/).filter(Boolean).length,
          ),
      )
      .toBe(3);

    // Discounted scan uses the Etsy wording.
    await sortSelect.selectOption('default');
    await discount.check();
    await page.locator('#jjm-scan').click();
    await expect(scanStatus).toHaveText('1 page · 3 discounted products', {
      timeout: 20_000,
    });
    await expect(page.locator('.jjm-hit-weight')).toHaveCount(2);
    await expect(page.locator('.jjm-hit-video')).toHaveCount(2);

    // Variant enrichment exposes the size/price bait-and-switch.
    await page.locator('.jjm-results-variants').click();
    await expect(page.locator('.jjm-hit-variant')).toHaveCount(9, { timeout: 20_000 });
    await expect(
      page.locator('.jjm-hit--etsy').first().locator('.jjm-hit-variant-price', {
        hasText: '$39.99',
      }),
    ).toHaveCount(1);
    await expect(page.locator('.jjm-hit-variants--spread').first()).toBeVisible();
    await expect
      .poll(async () =>
        page
          .locator('.jjm-hit-video')
          .first()
          .evaluate((el) => {
            const video = el as HTMLVideoElement;
            return { autoplay: video.autoplay, muted: video.muted, loop: video.loop };
          }),
      )
      .toEqual({ autoplay: true, muted: true, loop: true });

    // Clicking a card opens the full-resolution gallery; Escape and the X close it.
    const galleryCard = page.locator('.jjm-hit--etsy').first();
    const lightbox = page.locator('#jjm-lightbox');
    await galleryCard.click();
    await expect(lightbox).toBeVisible();
    await expect(page.locator('.jjm-lightbox-thumb')).toHaveCount(5);
    await expect(page.locator('.jjm-lightbox-counter')).toHaveText('1 / 5');
    await page.locator('.jjm-lightbox-next').click();
    await expect(page.locator('.jjm-lightbox-counter')).toHaveText('2 / 5');
    await expect
      .poll(() =>
        page.locator('.jjm-lightbox-image').getAttribute('src'),
      )
      .toContain('il_1588xN');
    await page.waitForTimeout(500);
    await page.screenshot({ path: LIGHTBOX_SCREENSHOT_PATH });
    await page.keyboard.press('Escape');
    await expect(lightbox).toHaveCount(0);

    await galleryCard.click();
    await expect(lightbox).toBeVisible();
    await page.locator('.jjm-lightbox-close').click();
    await expect(lightbox).toHaveCount(0);

    await galleryCard.click();
    await expect(lightbox).toBeVisible();
    await lightbox.click({ position: { x: 4, y: 4 } });
    await expect(lightbox).toHaveCount(0);

    // Changing a filter re-filters the existing scan without rescanning.
    await minDiscount.fill('40');
    await expect(page.locator('.jjm-hit')).toHaveCount(1);
    await expect(scanStatus).toHaveText('1 page · 1 discounted product');
    await expect(page.locator('.jjm-results-summary-text')).toHaveText(
      'Showing 1 of 6 scanned',
    );
    await expect(
      page.locator('.jjm-results-chip', { hasText: 'Min 40% off' }),
    ).toHaveCount(1);
    await minDiscount.fill('');
    await expect(page.locator('.jjm-hit')).toHaveCount(3);
    await expect(scanStatus).toHaveText('1 page · 3 discounted products');
    await expect(
      page.locator('.jjm-results-chip', { hasText: 'Min 40% off' }),
    ).toHaveCount(0);

    // Hide item persists across reloads and can be undone.
    await page.locator('.jjm-hit-hide').first().click();
    await expect(page.locator('.jjm-hit')).toHaveCount(2);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#jjm-bar')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#jjm-dark')).toBeChecked();
    await expect(page.locator('html')).toHaveClass(/jjm-dark-etsy/);
    await page.locator('#jjm-scan').click();
    await expect(page.locator('.jjm-hit')).toHaveCount(2, { timeout: 20_000 });
    await expect(page.locator('.jjm-results-columns')).toHaveValue('3');

    await page.locator('.jjm-results-unhide').click();
    await page.locator('#jjm-scan').click();
    await expect(page.locator('.jjm-hit')).toHaveCount(3, { timeout: 20_000 });

    // Layout: media on top, copy below, outlined price over the media.
    const firstCard = page.locator('.jjm-hit--etsy').first();
    await expect(firstCard.locator('.jjm-hit-media .jjm-hit-bg')).toHaveCount(1);
    await expect(firstCard.locator('.jjm-hit-media .jjm-hit-price')).toHaveCount(1);
    await expect(firstCard.locator('.jjm-hit-body .jjm-hit-title')).toHaveCount(1);
    await expect(firstCard.locator('.jjm-hit-media .jjm-hit-title')).toHaveCount(0);
    expect(
      await firstCard
        .locator('.jjm-hit-media .jjm-hit-price')
        .evaluate((el) => getComputedStyle(el).webkitTextStrokeWidth),
    ).toBe('3px');

    const mediaBox = await firstCard.locator('.jjm-hit-media').boundingBox();
    const bodyBox = await firstCard.locator('.jjm-hit-body').boundingBox();
    expect(mediaBox).not.toBeNull();
    expect(bodyBox).not.toBeNull();
    expect(bodyBox!.y).toBeGreaterThanOrEqual(mediaBox!.y + mediaBox!.height - 1);

    // Hover preview: zoomed image and other-listing thumbnails.
    await expect(firstCard.locator('.jjm-hit-thumb')).toHaveCount(0);
    await firstCard.hover();
    await expect(firstCard.locator('.jjm-hit-thumb')).toHaveCount(3);
    await expect
      .poll(() =>
        firstCard
          .locator('.jjm-hit-bg')
          .evaluate((el) => getComputedStyle(el).transform),
      )
      .not.toBe('none');

    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });
    expect(existsSync(SCREENSHOT_PATH)).toBe(true);

    await page.locator('#jjm-dark').uncheck();
    await expect(page.locator('html')).not.toHaveClass(/jjm-dark-etsy/);

    // Dark mode also follows the visitor to listing pages without mounting the bar.
    await page.locator('#jjm-dark').check();
    await page.goto('https://www.etsy.com/listing/1479222261/guitar-string-bracelets', {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.locator('#jjm-bar')).toHaveCount(0);
    await expect(page.locator('html')).toHaveClass(/jjm-dark-etsy/);
    await expect
      .poll(() => page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe('rgb(16, 16, 16)');
  } finally {
    await context.close();
    rmSync(PROFILE_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildPageUrl, fetchScanPages } from '../src/content/scan-pages';
import { amazonSite, extractHits } from '../src/content/sites/amazon';
import { couponLabel, CARD_SELECTOR } from '../src/content/amazon';
import type { ScanProgress } from '../src/content/types';

const FIXTURES = resolve(process.cwd(), 'test/fixtures');

function fixtureDocument(name: string): Document {
  return new DOMParser().parseFromString(
    readFileSync(join(FIXTURES, name), 'utf8'),
    'text/html',
  );
}

function stubFetch(html: string): typeof fetch {
  return (async () => ({
    ok: true,
    status: 200,
    text: async () => html,
  })) as unknown as typeof fetch;
}

describe('buildPageUrl', () => {
  test('sets the page parameter and preserves the search query', () => {
    const url = new URL(buildPageUrl('https://www.amazon.com/s?k=usb+cable&ref=nb_sb_noss', 3));
    expect(url.pathname).toBe('/s');
    expect(url.searchParams.get('k')).toBe('usb cable');
    expect(url.searchParams.get('page')).toBe('3');
    expect(url.searchParams.get('ref')).toBe('nb_sb_noss');
  });

  test('replaces an existing page parameter', () => {
    const url = new URL(buildPageUrl('https://www.amazon.com/s?k=usb&page=2', 4));
    expect(url.searchParams.get('page')).toBe('4');
  });
});

describe('extractHits', () => {
  test('extracts every product and marks its coupon state', () => {
    const hits = extractHits(fixtureDocument('serp.html'), 1);

    expect(hits.map((hit) => hit.asin)).toEqual([
      'B0JJMCOUPTX',
      'B0JJMSELECTR',
      'B0JJMSPONSOR',
      'B0JJMPLAIN1',
      'B0JJMORGANZ',
      'B0JJMPLAIN2',
    ]);

    expect(hits.filter((hit) => hit.hasCoupon).map((hit) => hit.asin)).toEqual([
      'B0JJMCOUPTX',
      'B0JJMSELECTR',
      'B0JJMSPONSOR',
    ]);

    expect(hits[0]).toMatchObject({
      title: 'Anker USB-C to USB-C Cable',
      page: 1,
      url: 'https://www.amazon.com/dp/B0JJMCOUPTX',
    });
    expect(hits[0]?.coupon).toContain('coupon');
    expect(hits[1]?.sponsored).toBe(true);
  });

  test('extracts Amazon-style card details', () => {
    const hits = extractHits(fixtureDocument('coupon-rich-card.html'), 1);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      asin: 'B0JJMRICH01',
      title: 'Parrot Toys Hanging Interactive Chew Toys',
      price: '$8.99',
      listPrice: '$9.99',
      rating: '4.6',
      reviews: '57',
      bought: '300+ bought in past month',
      delivery: 'FREE delivery Mon, Nov 30 on $35 of items shipped by Amazon',
      image: 'https://m.media-amazon.com/images/I/71example.jpg',
      prime: true,
      coupon: 'Coupon price $8.54',
      hasCoupon: true,
    });
  });

  test('drops images from non-Amazon hosts', () => {
    const doc = fixtureDocument('coupon-rich-card.html');
    doc.querySelector('img.s-image')?.setAttribute('src', 'https://evil.example/tracker.png');

    const hits = extractHits(doc, 1);

    expect(hits[0]?.image).toBe('');
  });

  test('strips scripts and Prime signup boilerplate from delivery text', () => {
    const hits = extractHits(fixtureDocument('delivery-noisy.html'), 1);

    expect(hits[0]?.delivery).toBe(
      'FREE delivery Mon, Nov 30 on $35 of items shipped by Amazon',
    );
    expect(hits[1]?.delivery).toBe('');
  });

  test('marks a "Coupon Organizer" title and Subscribe & Save promos as non-coupon', () => {
    const hits = extractHits(fixtureDocument('serp-page2.html'), 2);

    expect(hits.map((hit) => [hit.asin, hit.hasCoupon])).toEqual([
      ['B0JJMCOUPTX', true],
      ['B0JJMCOUP09', true],
      ['B0JJMPLAIN9', false],
      ['B0JJMSUB02', false],
    ]);
  });
});

describe('couponLabel', () => {
  test('prefers the visible coupon wording', () => {
    const card = fixtureDocument('coupon-applied.html').querySelector<HTMLElement>(CARD_SELECTOR);
    expect(card).not.toBeNull();
    expect(couponLabel(card as HTMLElement)).toContain('coupon applied');
  });

  test('condenses a "Coupon price" tile to its price label', () => {
    const card = fixtureDocument('coupon-price.html').querySelector<HTMLElement>(CARD_SELECTOR);
    expect(card).not.toBeNull();
    expect(couponLabel(card as HTMLElement)).toBe('Coupon price $14.45');
  });
});

describe('fetchScanPages', () => {
  test('reuses page 1, fetches later pages, and dedupes by ASIN', async () => {
    const page2 = readFileSync(join(FIXTURES, 'serp-page2.html'), 'utf8');
    const progress: ScanProgress[] = [];

    const result = await fetchScanPages({
      site: amazonSite,
      currentUrl: 'https://www.amazon.com/s?k=usb+cable',
      pages: 2,
      doc: fixtureDocument('serp.html'),
      delayMs: 0,
      fetchImpl: stubFetch(page2),
      includeHit: (hit) => hit.hasCoupon,
      onProgress: (value) => progress.push(value),
    });

    expect(result.errors).toEqual([]);
    expect(result.hits.map((hit) => hit.asin)).toEqual([
      'B0JJMCOUPTX',
      'B0JJMSELECTR',
      'B0JJMSPONSOR',
      'B0JJMCOUP09',
    ]);
    expect(result.hits.find((hit) => hit.asin === 'B0JJMCOUP09')?.page).toBe(2);
    expect(result.all).toHaveLength(9);
    expect(progress.at(-1)).toEqual({ done: 2, total: 2, hits: 4 });
  });

  test('returns every product when the caller supplies no predicate', async () => {
    const page2 = readFileSync(join(FIXTURES, 'serp-page2.html'), 'utf8');

    const result = await fetchScanPages({
      site: amazonSite,
      currentUrl: 'https://www.amazon.com/s?k=usb+cable',
      pages: 2,
      doc: fixtureDocument('serp.html'),
      delayMs: 0,
      fetchImpl: stubFetch(page2),
    });

    expect(result.hits).toHaveLength(9);
    expect(result.hits.map((hit) => hit.asin)).toContain('B0JJMPLAIN9');
    expect(result.errors).toEqual([]);
  });

  test('honors a caller predicate combining coupon and sponsored rules', async () => {
    const result = await fetchScanPages({
      site: amazonSite,
      currentUrl: 'https://www.amazon.com/s?k=usb+cable',
      pages: 1,
      doc: fixtureDocument('serp.html'),
      includeHit: (hit) => hit.hasCoupon && !hit.sponsored,
    });

    expect(result.hits.map((hit) => hit.asin)).toEqual(['B0JJMCOUPTX', 'B0JJMSPONSOR']);
  });

  test('reports a bot-check page instead of trusting it', async () => {
    const result = await fetchScanPages({
      site: amazonSite,
      currentUrl: 'https://www.amazon.com/s?k=usb+cable',
      pages: 2,
      doc: fixtureDocument('serp.html'),
      delayMs: 0,
      fetchImpl: stubFetch('<html><head><title>Robot Check</title></head><body></body></html>'),
      includeHit: (hit) => hit.hasCoupon,
    });

    expect(result.hits).toHaveLength(3);
    expect(result.errors[0]).toContain('bot check');
  });

  test('records an HTTP failure without discarding earlier hits', async () => {
    const failing = (async () => ({
      ok: false,
      status: 503,
      text: async () => '',
    })) as unknown as typeof fetch;

    const result = await fetchScanPages({
      site: amazonSite,
      currentUrl: 'https://www.amazon.com/s?k=usb+cable',
      pages: 3,
      doc: fixtureDocument('serp.html'),
      delayMs: 0,
      fetchImpl: failing,
      includeHit: (hit) => hit.hasCoupon,
    });

    expect(result.hits).toHaveLength(3);
    expect(result.errors).toEqual(['Page 2: HTTP 503', 'Page 3: HTTP 503']);
  });
});

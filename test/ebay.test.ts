import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { pickSite } from '../src/content/sites';
import { ebaySite } from '../src/content/sites/ebay';

const FIXTURES = resolve(process.cwd(), 'test/fixtures');

function fixtureDocument(name: string): Document {
  return new DOMParser().parseFromString(
    readFileSync(join(FIXTURES, name), 'utf8'),
    'text/html',
  );
}

describe('ebay adapter', () => {
  test('extracts items, excluding the Shop on eBay placeholder', () => {
    const hits = ebaySite.extractHits(fixtureDocument('ebay-serp.html'), 1);

    expect(hits.map((hit) => hit.asin)).toEqual([
      '111111111111',
      '222222222222',
      '333333333333',
      '444444444444',
    ]);

    expect(hits[0]).toMatchObject({
      site: 'ebay',
      title: 'Natural Septarian Geode Crystal',
      price: '$50.00',
      listPrice: '$100.00',
      coupon: '50% off',
      hasCoupon: true,
      sponsored: true,
      rating: '4.9',
      reviews: '278',
      delivery: 'Free delivery',
      image: 'https://i.ebayimg.com/images/g/aaa/s-l500.webp',
      page: 1,
      url: 'https://www.ebay.com/itm/111111111111',
    });

    expect(hits[1]?.image).toBe('https://i.ebayimg.com/images/g/bbb/s-l500.webp');
    expect(hits[2]?.coupon).toBe('25% off');
    expect(hits[3]).toMatchObject({ hasCoupon: false, coupon: '', rating: '' });
  });

  test('scan marks discounts and ratings on cards', () => {
    const doc = fixtureDocument('ebay-serp.html');

    expect(ebaySite.scan(doc)).toEqual({ total: 4, coupons: 2 });

    const card = doc.querySelector<HTMLElement>('[data-listingid="111111111111"]');
    expect(card?.dataset.jjmCoupon).toBe('1');
    expect(card?.dataset.jjmSponsored).toBe('1');
    expect(card?.dataset.jjmPrice).toBe('50');
    expect(card?.dataset.jjmRating).toBe('4.9');
    expect(card?.dataset.jjmRatings).toBe('278');
    expect(card?.dataset.jjmDiscount).toBe('50');
    expect(card?.dataset.jjmBrand).toContain('crystalshop');
  });

  test('page helpers, pagination and site selection', () => {
    expect(ebaySite.isSearchPage(new URL('https://www.ebay.com/sch/i.html?_nkw=x'))).toBe(true);
    expect(ebaySite.isProductPage(new URL('https://www.ebay.com/itm/123456789'))).toBe(true);
    expect(ebaySite.buildPageUrl('https://www.ebay.com/sch/i.html?_nkw=x', 2)).toContain(
      '_pgn=2',
    );
    expect(ebaySite.couponLabel).toBe('Has discount');
    expect(ebaySite.supportsRatings).toBe(true);

    expect(pickSite(new URL('https://www.ebay.com/sch/i.html'))?.id).toBe('ebay');
  });
});

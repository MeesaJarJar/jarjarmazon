import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { pickSite } from '../src/content/sites';
import { microcenterSite } from '../src/content/sites/microcenter';
import { targetSite } from '../src/content/sites/target';
import { walmartSite } from '../src/content/sites/walmart';

const FIXTURES = resolve(process.cwd(), 'test/fixtures');

function fixtureDocument(name: string): Document {
  return new DOMParser().parseFromString(
    readFileSync(join(FIXTURES, name), 'utf8'),
    'text/html',
  );
}

describe('walmart adapter', () => {
  test('extracts rollback pricing, ratings, sponsored and images', () => {
    const hits = walmartSite.extractHits(fixtureDocument('walmart-serp.html'), 1);

    expect(hits.map((hit) => hit.asin)).toEqual(['111222333', '444555666']);
    expect(hits[0]).toMatchObject({
      site: 'walmart',
      title: "D'Addario EJ10 Bronze Acoustic Guitar Strings",
      price: '$9.49',
      listPrice: '$11.25',
      coupon: '16% off',
      hasCoupon: true,
      sponsored: true,
      rating: '4.8',
      reviews: '33',
      delivery: 'Free delivery',
      image: 'https://i5.walmartimages.com/seo/x.jpg',
      url: 'https://www.walmart.com/ip/111222333',
    });
    expect(hits[1]).toMatchObject({ hasCoupon: false, rating: '4.5', reviews: '' });
  });

  test('scan and pagination', () => {
    const doc = fixtureDocument('walmart-serp.html');
    expect(walmartSite.scan(doc)).toEqual({ total: 2, coupons: 1 });
    expect(walmartSite.buildPageUrl('https://www.walmart.com/search?q=x', 2)).toContain('page=2');
    expect(walmartSite.isSearchPage(new URL('https://www.walmart.com/search?q=x'))).toBe(true);
    expect(pickSite(new URL('https://www.walmart.com/search'))?.id).toBe('walmart');
  });
});

describe('target adapter', () => {
  test('extracts price ranges, reg prices, ratings and sponsorship', () => {
    const hits = targetSite.extractHits(fixtureDocument('target-serp.html'), 1);

    expect(hits.map((hit) => hit.asin)).toEqual(['87849615', '12345678']);
    expect(hits[0]).toMatchObject({
      site: 'target',
      title: 'Ashthorpe Beginner Acoustic Guitar',
      price: '$53.99',
      hasCoupon: false,
      sponsored: true,
      rating: '3',
      reviews: '13',
      delivery: 'Shipping arrives Fri, Dec 4',
      image: 'https://target.scene7.com/is/image/Target/GUEST_1',
      url: 'https://www.target.com/p/-/A-87849615',
    });
    expect(hits[1]).toMatchObject({ price: '$56.39', listPrice: '$93.99', hasCoupon: true });
    expect(hits[1]?.coupon).toBe('40% off');
  });

  test('scan and Nao pagination', () => {
    const doc = fixtureDocument('target-serp.html');
    expect(targetSite.scan(doc)).toEqual({ total: 2, coupons: 1 });
    expect(targetSite.buildPageUrl('https://www.target.com/s?searchTerm=x', 2)).toContain('Nao=24');
    expect(targetSite.isProductPage(new URL('https://www.target.com/p/x/-/A-87849615'))).toBe(
      true,
    );
    expect(pickSite(new URL('https://www.target.com/s'))?.id).toBe('target');
  });
});

describe('microcenter adapter', () => {
  test('extracts title, price, was price and Bazaarvoice ratings', () => {
    const hits = microcenterSite.extractHits(fixtureDocument('microcenter-serp.html'), 1);

    expect(hits.map((hit) => hit.asin)).toEqual(['416607', '222222']);
    expect(hits[0]).toMatchObject({
      site: 'microcenter',
      title: 'Avery 22802 Printable Tags with Strings',
      price: '$15.99',
      hasCoupon: false,
      rating: '5',
      reviews: '2',
      delivery: 'USUALLY SHIPS IN 5-7 BUSINESS DAYS',
      image: 'https://productimages.microcenter.com/0416607_671271.jpg',
      url: 'https://www.microcenter.com/product/416607',
    });
    expect(hits[1]).toMatchObject({ price: '$19.99', listPrice: '$29.99', hasCoupon: true });
    expect(hits[1]?.coupon).toBe('33% off');
  });

  test('scan, pagination and site selection', () => {
    const doc = fixtureDocument('microcenter-serp.html');
    expect(microcenterSite.scan(doc)).toEqual({ total: 2, coupons: 1 });
    expect(
      microcenterSite.buildPageUrl(
        'https://www.microcenter.com/search/search_results.aspx?Ntt=x',
        2,
      ),
    ).toContain('page=2');
    expect(pickSite(new URL('https://www.microcenter.com/search/search_results.aspx'))?.id).toBe(
      'microcenter',
    );
  });
});

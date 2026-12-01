import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { pickSite } from '../src/content/sites';
import { etsySite, parseVariants } from '../src/content/sites/etsy';

const FIXTURES = resolve(process.cwd(), 'test/fixtures');

function fixtureDocument(name: string): Document {
  return new DOMParser().parseFromString(
    readFileSync(join(FIXTURES, name), 'utf8'),
    'text/html',
  );
}

describe('etsy adapter', () => {
  test('extracts discounted and organic listings', () => {
    const hits = etsySite.extractHits(fixtureDocument('etsy-serp.html'), 1);

    expect(hits.map((hit) => hit.asin)).toEqual([
      '1479222261',
      '1100608957',
      '710997496',
    ]);

    expect(hits[0]).toMatchObject({
      title: 'Guitar String Bracelets, Guitar Spring Bracelets (4.8kg)',
      weightMinKg: 4.8,
      weightMaxKg: 4.8,
      weightLabel: '4.8 kg',
      seller: 'MoonliDesigns',
      videoUrl: 'https://v.etsystatic.com/fixture-1.mp4',
      price: '$20.60',
      listPrice: '$27.47',
      coupon: '25% off',
      hasCoupon: true,
      sponsored: true,
      delivery: 'Free shipping',
      image: 'https://i.etsystatic.com/6856094/r/il/4ad7df/4942369221/il_255x319.jpg',
      page: 1,
      url: 'https://www.etsy.com/listing/1479222261',
    });

    expect(hits[1]).toMatchObject({ hasCoupon: false, sponsored: false, coupon: '' });

    // No "% off" wording: derived from list price > sale price.
    expect(hits[2]?.hasCoupon).toBe(true);
    expect(hits[2]?.coupon).toBe('25% off');
  });

  test('scan marks cards and their grid slots, counting discounts', () => {
    const doc = fixtureDocument('etsy-serp.html');

    expect(etsySite.scan(doc)).toEqual({ total: 3, coupons: 2 });

    const card = doc.querySelector<HTMLElement>('[data-listing-id="1479222261"]');
    const slot = card?.closest<HTMLElement>('li');

    expect(card?.dataset.jjmCoupon).toBe('1');
    expect(card?.dataset.jjmSponsored).toBe('1');
    expect(card?.dataset.jjmPrice).toBe('20.6');
    expect(card?.dataset.jjmDiscount).toBe('25');
    expect(card?.dataset.jjmWeight).toBe('4.8 kg');
    expect(card?.dataset.jjmSeller).toBe('MoonliDesigns');
    expect(card?.dataset.jjmWeightMin).toBe('4.8');
    expect(card?.dataset.jjmTitle).toContain('Guitar String Bracelets');
    expect(slot?.dataset.jjmCoupon).toBe('1');
  });

  test('extracts market-page cards with h2 titles and "Etsy seller" ads', () => {
    const hits = etsySite.extractHits(fixtureDocument('etsy-market.html'), 2);

    expect(hits.map((hit) => hit.asin)).toEqual([
      '4531247080',
      '1693759400',
      '710997496',
      '4581752123',
    ]);
    expect(hits[0]).toMatchObject({
      title: 'Gem Red Crocoite Crystals on Matrix',
      price: '$168.99',
      listPrice: '$259.99',
      coupon: '35% off',
      hasCoupon: true,
      sponsored: true,
      page: 2,
    });
    expect(hits[1]).toMatchObject({
      title: 'MASSIVE Sugar Quartz Geodes (4.8kg)',
      weightMinKg: 4.8,
      weightMaxKg: 4.8,
      coupon: '20% off',
      sponsored: false,
    });
    expect(hits[2]?.hasCoupon).toBe(false);
    expect(hits[2]?.title).toBe('White Silver Bracelet Guitar String');
  });

  test('parses variant labels and prices from the PDP selects', () => {
    const variants = parseVariants(fixtureDocument('etsy-listing.html'));

    expect(variants).toEqual([
      { label: 'Small / 2oz', price: 1.99 },
      { label: 'Medium / 2lb', price: 39.99 },
      { label: 'Large / 5lb', price: 89.99 },
    ]);
  });

  test('page helpers and site selection', () => {
    expect(etsySite.isSearchPage(new URL('https://www.etsy.com/search?q=guitar'))).toBe(true);
    expect(
      etsySite.isSearchPage(
        new URL('https://www.etsy.com/market/realgar_crystals?ref=pagination&page=2'),
      ),
    ).toBe(true);
    expect(etsySite.isSearchPage(new URL('https://www.etsy.com/c/crystals'))).toBe(true);
    expect(etsySite.isSearchPage(new URL('https://www.etsy.com/shop/MoonliDesigns'))).toBe(true);
    expect(etsySite.isSearchPage(new URL('https://www.etsy.com/listing/1/x'))).toBe(false);
    expect(etsySite.isSearchPage(new URL('https://www.etsy.com/favorites'))).toBe(false);
    expect(etsySite.isProductPage(new URL('https://www.etsy.com/listing/123456/guitar'))).toBe(
      true,
    );
    expect(etsySite.buildPageUrl('https://www.etsy.com/search?q=guitar', 2)).toContain('page=2');
    expect(etsySite.supportsRatings).toBe(false);
    expect(etsySite.couponLabel).toBe('Has discount');

    expect(pickSite(new URL('https://www.etsy.com/search'))?.id).toBe('etsy');
    expect(pickSite(new URL('https://www.amazon.com/s'))?.id).toBe('amazon');
    expect(pickSite(new URL('https://example.com/'))).toBeNull();
  });
});

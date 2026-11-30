import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  CARD_SELECTOR,
  collectCards,
  hasCoupon,
  isSearchResultsPage,
  isSponsored,
  scan,
} from '../src/content/amazon';

const FIXTURES = resolve(process.cwd(), 'test/fixtures');

function fixtureDocument(name: string): Document {
  const html = readFileSync(join(FIXTURES, name), 'utf8');
  return new DOMParser().parseFromString(html, 'text/html');
}

function fixtureCard(name: string): HTMLElement {
  const card = fixtureDocument(name).querySelector<HTMLElement>(CARD_SELECTOR);
  if (!card) {
    throw new Error(`Fixture ${name} did not contain a result card`);
  }
  return card;
}

describe('hasCoupon', () => {
  test('detects coupon text such as "Save 10% with coupon"', () => {
    expect(hasCoupon(fixtureCard('coupon-text.html'))).toBe(true);
  });

  test('detects a coupon card via .s-coupon-trigger alone', () => {
    expect(hasCoupon(fixtureCard('coupon-trigger.html'))).toBe(true);
  });

  test('returns false for a plain result card', () => {
    expect(hasCoupon(fixtureCard('plain.html'))).toBe(false);
  });

  test('does not treat a "Coupon Organizer" product title as an offer', () => {
    expect(hasCoupon(fixtureCard('coupon-organizer.html'))).toBe(false);
  });

  test('detects a sponsored card that has a coupon', () => {
    expect(hasCoupon(fixtureCard('sponsored-coupon.html'))).toBe(true);
  });

  test('does not treat a "Subscribe & Save" promo as a coupon', () => {
    expect(hasCoupon(fixtureCard('subscribe-promo.html'))).toBe(false);
  });

  test('detects live-style "off coupon applied" text', () => {
    expect(hasCoupon(fixtureCard('coupon-applied.html'))).toBe(true);
  });

  test('detects Amazon\'s "Coupon price" tile', () => {
    expect(hasCoupon(fixtureCard('coupon-price.html'))).toBe(true);
  });

  test('ignores coupon signals under aria-hidden="true"', () => {
    const card = fixtureCard('aria-hidden-coupon.html');
    expect(card.textContent).toContain('coupon');
    expect(hasCoupon(card)).toBe(false);
  });
});

describe('isSponsored', () => {
  test('flags a labeled sponsored card', () => {
    expect(isSponsored(fixtureCard('sponsored-coupon.html'))).toBe(true);
  });

  test('does not flag an organic card', () => {
    expect(isSponsored(fixtureCard('plain.html'))).toBe(false);
  });

  test('treats every tile in a sponsored carousel widget as sponsored', () => {
    const doc = fixtureDocument('carousel.html');
    const widget = doc.getElementById('plain-widget');
    widget?.classList.add('AdHolder');

    scan(doc);

    const tile = doc.querySelector<HTMLElement>('[data-asin="B0JJMCART01"]');
    expect(tile?.dataset.jjmSponsored).toBe('1');
    expect(widget?.getAttribute('data-jjm-sponsored')).toBe('1');
  });
});

describe('markSponsoredBlocks', () => {
  test('marks ad-only blocks and leaves organic blocks alone', () => {
    const doc = fixtureDocument('sponsored-blocks.html');

    scan(doc);

    expect(doc.getElementById('brands-block')?.dataset.jjmSponsored).toBe('1');
    expect(doc.getElementById('footer-ad')?.dataset.jjmSponsored).toBe('1');
    expect(doc.getElementById('wide-ad')?.dataset.jjmSponsored).toBe('1');
    expect(doc.getElementById('trending-block')?.dataset.jjmSponsored).toBe('1');
    expect(doc.getElementById('organic-block')?.hasAttribute('data-jjm-sponsored')).toBe(false);
  });
});

describe('scan', () => {
  test('writes coupon attributes and returns accurate totals', () => {
    const doc = fixtureDocument('serp.html');
    const cards = collectCards(doc);

    expect(cards).toHaveLength(6);
    expect(cards.every((card) => !card.hasAttribute('data-jjm-coupon'))).toBe(true);

    const result = scan(doc);

    expect(result).toEqual({ total: 6, coupons: 3 });
    expect(cards.map((card) => card.dataset.jjmCoupon)).toEqual([
      '1',
      '1',
      '1',
      '0',
      '0',
      '0',
    ]);
    expect(cards.filter((card) => card.dataset.jjmCoupon === '1')).toHaveLength(3);
    expect(
      cards.filter((card) => card.dataset.jjmSponsored === '1').map((card) => card.dataset.asin),
    ).toEqual(['B0JJMSELECTR']);
  });
});

describe('carousels', () => {
  test('collects carousel tiles and marks widgets that have no coupons', () => {
    const doc = fixtureDocument('carousel.html');

    const result = scan(doc);
    expect(result).toEqual({ total: 4, coupons: 1 });

    const plainWidget = doc.getElementById('plain-widget');
    const couponWidget = doc.getElementById('coupon-widget');
    expect(plainWidget?.hasAttribute('data-jjm-empty-widget')).toBe(true);
    expect(couponWidget?.hasAttribute('data-jjm-empty-widget')).toBe(false);

    const tile = doc.querySelector<HTMLElement>('[data-asin="B0JJMCART01"]');
    const slot = tile?.closest<HTMLElement>('li.a-carousel-card');
    expect(tile?.dataset.jjmCoupon).toBe('0');
    expect(slot?.dataset.jjmCoupon).toBe('0');
  });

  test('never marks a widget without product tiles (facet panels)', () => {
    const doc = fixtureDocument('carousel.html');
    const facets = doc.createElement('div');
    facets.className = 's-widget';
    facets.id = 'facets-widget';
    facets.innerHTML = '<div class="a-carousel"><ol class="a-carousel"></ol></div>';
    doc.body.append(facets);

    scan(doc);

    expect(facets.hasAttribute('data-jjm-empty-widget')).toBe(false);
  });
});

describe('cardMetrics', () => {
  test('records price, stars, rating count and brand on scanned cards', () => {
    const doc = fixtureDocument('coupon-rich-card.html');

    scan(doc);

    const card = doc.querySelector<HTMLElement>(CARD_SELECTOR);
    expect(card?.dataset.jjmPrice).toBe('8.99');
    expect(card?.dataset.jjmEffective).toBe('8.54');
    expect(card?.dataset.jjmList).toBe('9.99');
    expect(card?.dataset.jjmRating).toBe('4.6');
    expect(card?.dataset.jjmRatings).toBe('57');
    expect(card?.dataset.jjmDiscount).toBe('14.5');
    expect(card?.dataset.jjmBrand?.toLowerCase()).toContain('parrot toys hanging');
    expect(card?.dataset.jjmTitle).toBe('Parrot Toys Hanging Interactive Chew Toys');
  });
});

describe('isSearchResultsPage', () => {
  test('only accepts Amazon /s search result URLs', () => {
    expect(isSearchResultsPage(new URL('https://www.amazon.com/s?k=usb'))).toBe(true);
    expect(isSearchResultsPage(new URL('https://www.amazon.com/s/'))).toBe(true);
    expect(
      isSearchResultsPage(
        new URL('https://www.amazon.com/s/ref=nb_sb_noss?url=search-alias%3Daps'),
      ),
    ).toBe(true);
    expect(
      isSearchResultsPage(new URL('https://www.amazon.com/s/ref=sr_pg_2?k=usb&page=2')),
    ).toBe(true);
    expect(isSearchResultsPage(new URL('https://www.amazon.com/dp/B000'))).toBe(false);
    expect(isSearchResultsPage(new URL('https://www.amazon.com/'))).toBe(false);
  });
});

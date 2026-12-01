import { describe, expect, test } from 'vitest';
import {
  discountPercent,
  effectivePrice,
  emptyFilters,
  hasActiveFilters,
  matchesFilters,
  parseCount,
  parsePrice,
  parseRating,
  sortHits,
  type CardMetrics,
} from '../src/content/filters';

describe('parsePrice', () => {
  test('parses dollar amounts and takes the first value of a range', () => {
    expect(parsePrice('$9.99')).toBe(9.99);
    expect(parsePrice('$1,299.00')).toBe(1299);
    expect(parsePrice('$9.99 - $19.99')).toBe(9.99);
    expect(parsePrice('')).toBeNull();
  });
});

describe('parseRating', () => {
  test('reads the numeric star rating', () => {
    expect(parseRating('4.6 out of 5 stars')).toBe(4.6);
    expect(parseRating('4.0')).toBe(4);
    expect(parseRating('')).toBeNull();
  });
});

describe('parseCount', () => {
  test('expands K and M suffixes', () => {
    expect(parseCount('57')).toBe(57);
    expect(parseCount('2.7K')).toBe(2700);
    expect(parseCount('1.2M')).toBe(1_200_000);
    expect(parseCount('')).toBeNull();
  });
});

describe('effectivePrice', () => {
  test('understands Amazon coupon wording', () => {
    expect(effectivePrice('$10.00', 'Coupon price $8.00')).toBe(8);
    expect(effectivePrice('$10.00', 'Save 10% with coupon')).toBe(9);
    expect(effectivePrice('$10.00', 'Clip 8% coupon')).toBe(9.2);
    expect(effectivePrice('$10.00', 'Save $2 off coupon')).toBe(8);
    expect(effectivePrice('$10.00', '')).toBe(10);
    expect(effectivePrice('', 'Coupon price $8.00')).toBeNull();
  });
});

describe('discountPercent', () => {
  test('uses coupon price against the original and coupon percentages', () => {
    expect(discountPercent('$10.00', '$20.00', '')).toBe(50);
    expect(discountPercent('$10.00', '', 'Save 10% with coupon')).toBe(10);
    expect(discountPercent('$10.00', '$20.00', 'Save 10% with coupon')).toBe(55);
    expect(discountPercent('$10.00', '', '')).toBeNull();
  });
});

describe('sortHits', () => {
  const hits = [
    { price: '$20.00', listPrice: '', coupon: '', rating: '4.0' },
    { price: '$10.00', listPrice: '$15.00', coupon: 'Coupon price $8.00', rating: '4.8' },
    { price: '$30.00', listPrice: '$30.00', coupon: '', rating: '' },
  ];

  test('sorts by coupon-adjusted price', () => {
    expect(sortHits(hits, 'price-asc').map((hit) => hit.price)).toEqual([
      '$10.00',
      '$20.00',
      '$30.00',
    ]);
  });

  test('sorts by discount and rating with missing values last', () => {
    expect(sortHits(hits, 'discount').map((hit) => hit.price)[0]).toBe('$10.00');
    expect(sortHits(hits, 'rating').map((hit) => hit.price)).toEqual([
      '$10.00',
      '$20.00',
      '$30.00',
    ]);
  });

  test('default leaves the original order', () => {
    expect(sortHits(hits, 'default')).toEqual(hits);
  });
});

describe('matchesFilters', () => {
  const metrics: CardMetrics = {
    price: 25,
    effective: 25,
    listPrice: null,
    rating: 4.4,
    ratings: 57,
    discount: null,
    brand: 'Anker USB-C Cable',
    title: 'Anker USB-C Cable 6ft',
  };

  test('empty filters allow everything', () => {
    expect(hasActiveFilters(emptyFilters())).toBe(false);
    expect(matchesFilters(metrics, emptyFilters())).toBe(true);
  });

  test('price bounds are inclusive and use the coupon price when present', () => {
    expect(matchesFilters(metrics, { ...emptyFilters(), priceMin: 25 })).toBe(true);
    expect(matchesFilters(metrics, { ...emptyFilters(), priceMax: 24.99 })).toBe(false);
    expect(
      matchesFilters({ ...metrics, price: 12, effective: 8 }, { ...emptyFilters(), priceMax: 9 }),
    ).toBe(true);
  });

  test('brand is a case-insensitive substring', () => {
    expect(matchesFilters(metrics, { ...emptyFilters(), brand: 'anker' })).toBe(true);
    expect(matchesFilters(metrics, { ...emptyFilters(), brand: 'sabrent' })).toBe(false);
  });

  test('title includes is a comma- or pipe-delimited OR list', () => {
    expect(matchesFilters(metrics, { ...emptyFilters(), titleIncludes: '6ft' })).toBe(true);
    expect(matchesFilters(metrics, { ...emptyFilters(), titleIncludes: 'hub|6ft' })).toBe(true);
    expect(matchesFilters(metrics, { ...emptyFilters(), titleIncludes: 'hub, 6ft' })).toBe(true);
    expect(matchesFilters(metrics, { ...emptyFilters(), titleIncludes: 'hub|bass' })).toBe(false);
    expect(
      matchesFilters(metrics, { ...emptyFilters(), titleIncludes: 'usb-c cable, 6ft' }),
    ).toBe(true);
  });

  test('hide sellers drops matching shop names', () => {
    expect(
      matchesFilters(
        { ...metrics, seller: 'MoonliDesigns' },
        { ...emptyFilters(), hideSellers: 'moonli|silver' },
      ),
    ).toBe(false);
    expect(
      matchesFilters(
        { ...metrics, seller: 'OtherShop' },
        { ...emptyFilters(), hideSellers: 'moonli|silver' },
      ),
    ).toBe(true);
  });

  test('exclude drops titles containing any pipe-delimited term', () => {
    expect(matchesFilters(metrics, { ...emptyFilters(), exclude: 'used|mini' })).toBe(true);
    expect(
      matchesFilters({ ...metrics, brand: 'Used Anker USB-C Cable' }, {
        ...emptyFilters(),
        exclude: 'used|mini',
      }),
    ).toBe(false);
    expect(
      matchesFilters({ ...metrics, brand: 'Used Anker USB-C Cable' }, {
        ...emptyFilters(),
        exclude: 'used anker',
      }),
    ).toBe(false);
  });

  test('minimum discount excludes items without a discount', () => {
    expect(
      matchesFilters({ ...metrics, discount: 35 }, { ...emptyFilters(), minDiscount: 30 }),
    ).toBe(true);
    expect(
      matchesFilters({ ...metrics, discount: 20 }, { ...emptyFilters(), minDiscount: 30 }),
    ).toBe(false);
    expect(matchesFilters(metrics, { ...emptyFilters(), minDiscount: 1 })).toBe(false);
  });

  test('rating floors use the rating count and star value', () => {
    expect(matchesFilters(metrics, { ...emptyFilters(), minRatings: 50 })).toBe(true);
    expect(matchesFilters(metrics, { ...emptyFilters(), minRatings: 58 })).toBe(false);
    expect(matchesFilters(metrics, { ...emptyFilters(), minStars: 4.4 })).toBe(true);
    expect(matchesFilters(metrics, { ...emptyFilters(), minStars: 4.5 })).toBe(false);
  });

  test('missing data excludes a card when its filter is active', () => {
    const empty: CardMetrics = {
      price: null,
      effective: null,
      listPrice: null,
      rating: null,
      ratings: null,
      discount: null,
      brand: '',
      title: '',
    };

    expect(matchesFilters(empty, { ...emptyFilters(), priceMax: 100 })).toBe(false);
    expect(matchesFilters(empty, { ...emptyFilters(), minStars: 1 })).toBe(false);
    expect(matchesFilters(empty, { ...emptyFilters(), minRatings: 1 })).toBe(false);
  });
});

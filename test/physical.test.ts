import { describe, expect, test } from 'vitest';
import { extractWeight, weightOverlaps } from '../src/content/physical';

describe('extractWeight', () => {
  test('parses single metric and imperial weights', () => {
    expect(extractWeight('4800g Natural Septarian Geode')?.minKg).toBeCloseTo(4.8);
    expect(extractWeight('4.8kg crystal')?.minKg).toBeCloseTo(4.8);
    expect(extractWeight('1,200g specimen')?.minKg).toBeCloseTo(1.2);
    expect(extractWeight('2.5 lbs stone')?.minKg).toBeCloseTo(1.13398, 4);
    expect(extractWeight('12 oz cluster')?.minKg).toBeCloseTo(0.34019, 4);
  });

  test('parses ranges as min and max', () => {
    const range = extractWeight('Septarian Egg 400–600g');
    expect(range?.minKg).toBeCloseTo(0.4);
    expect(range?.maxKg).toBeCloseTo(0.6);

    const spaced = extractWeight('50 - 200 g palm stone');
    expect(spaced?.minKg).toBeCloseTo(0.05);
    expect(spaced?.maxKg).toBeCloseTo(0.2);

    const mixed = extractWeight('800g-1.2kg specimen');
    expect(mixed?.minKg).toBeCloseTo(0.8);
    expect(mixed?.maxKg).toBeCloseTo(1.2);
  });

  test('parses compound pounds and ounces', () => {
    const compound = extractWeight('weighs 2 lb 3 oz');
    expect(compound?.minKg).toBeCloseTo(0.9922, 3);
  });

  test('ignores dimensions and non-weight text', () => {
    expect(extractWeight('230mm tall, 10x5x3cm')).toBeNull();
    expect(extractWeight('ships in 2-3 business days')).toBeNull();
    expect(extractWeight('')).toBeNull();
  });

  test('formats a readable label', () => {
    expect(extractWeight('4800g')?.label).toBe('4.8 kg');
    expect(extractWeight('400-600g')?.label).toBe('400 g–600 g');
  });
});

describe('weightOverlaps', () => {
  test('over 1kg excludes lower ranges and keeps overlapping ones', () => {
    expect(weightOverlaps({ minKg: 4.8, maxKg: 4.8 }, 1, null)).toBe(true);
    expect(weightOverlaps({ minKg: 0.4, maxKg: 0.6 }, 1, null)).toBe(false);
    expect(weightOverlaps({ minKg: 0.8, maxKg: 1.2 }, 1, null)).toBe(true);
  });

  test('unknown weight fails an active filter', () => {
    expect(weightOverlaps({ minKg: null, maxKg: null }, 1, null)).toBe(false);
    expect(weightOverlaps({ minKg: null, maxKg: null }, null, null)).toBe(true);
  });
});

import { describe, expect, test } from 'vitest';
import {
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  type PrefStorage,
  type Prefs,
} from '../src/content/prefs';

function memoryStorage(): PrefStorage & { values: Record<string, string> } {
  const values: Record<string, string> = {};

  return {
    values,
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value;
    },
  };
}

describe('prefs', () => {
  test('defaults keep sponsored products hidden', () => {
    expect(loadPrefs(memoryStorage())).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.showSponsored).toBe(false);
    expect(DEFAULT_PREFS.coupon).toBe(false);
    expect(DEFAULT_PREFS.onSale).toBe(false);
    expect(DEFAULT_PREFS.pages).toBe('3');
    expect(DEFAULT_PREFS.columns).toBe('auto');
    expect(DEFAULT_PREFS.darkMode).toBe(true);
  });

  test('round-trips every filter value', () => {
    const storage = memoryStorage();
    const prefs: Prefs = {
      coupon: true,
      onSale: true,
      showSponsored: true,
      hideSeen: true,
      darkMode: true,
      sort: 'price-asc',
      columns: '4',
      priceMin: '10',
      priceMax: '50',
      brand: 'anker',
      hideSellers: 'badshop|worse',
      titleIncludes: 'usb',
      exclude: 'used, mini',
      minRatings: '100',
      minStars: '4.5',
      minDiscount: '20',
      weightMin: '1',
      weightMax: '5',
      pages: '5',
    };

    savePrefs(prefs, storage);

    expect(loadPrefs(storage)).toEqual(prefs);
  });

  test('falls back to defaults on corrupt or hostile data', () => {
    const storage = memoryStorage();
    storage.values['jarjarmazon:prefs:v2'] = '{not json';

    expect(loadPrefs(storage)).toEqual(DEFAULT_PREFS);

    storage.values['jarjarmazon:prefs:v2'] = JSON.stringify({
      coupon: 'yes',
      showSponsored: 1,
      brand: 42,
      columns: '99',
      darkMode: 'yes',
    });

    const loaded = loadPrefs(storage);
    expect(loaded.coupon).toBe(false);
    expect(loaded.showSponsored).toBe(false);
    expect(loaded.brand).toBe('');
    expect(loaded.pages).toBe('3');
    expect(loaded.columns).toBe('auto');
    expect(loaded.darkMode).toBe(true);
  });

  test('legacy prefs migrate to dark while preserving filters', () => {
    const storage = memoryStorage();
    storage.values['jarjarmazon:prefs:v1'] = JSON.stringify({
      coupon: true,
      showSponsored: false,
      darkMode: false,
    });

    const loaded = loadPrefs(storage);
    expect(loaded.darkMode).toBe(true);
    expect(loaded.coupon).toBe(true);
    expect(loaded.showSponsored).toBe(false);

    // Once the visitor toggles it in v2, an explicit off choice is honored.
    storage.values['jarjarmazon:prefs:v2'] = JSON.stringify({ darkMode: false });
    expect(loadPrefs(storage).darkMode).toBe(false);
  });
});

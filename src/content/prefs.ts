import type { SortOption } from './filters';

export const COLUMN_CHOICES = ['auto', '2', '3', '4', '5', '6'] as const;
export type ColumnChoice = (typeof COLUMN_CHOICES)[number];

export interface Prefs {
  coupon: boolean;
  onSale: boolean;
  showSponsored: boolean;
  hideSeen: boolean;
  darkMode: boolean;
  sort: SortOption;
  columns: ColumnChoice;
  priceMin: string;
  priceMax: string;
  brand: string;
  hideSellers: string;
  titleIncludes: string;
  exclude: string;
  minRatings: string;
  minStars: string;
  minDiscount: string;
  weightMin: string;
  weightMax: string;
  pages: string;
}

const SORT_OPTIONS = new Set<SortOption>([
  'default',
  'price-asc',
  'price-desc',
  'discount',
  'rating',
]);

const COLUMN_OPTIONS = new Set<string>(COLUMN_CHOICES);

export const DEFAULT_PREFS: Prefs = {
  coupon: false,
  onSale: false,
  showSponsored: false,
  hideSeen: false,
  darkMode: true,
  sort: 'default',
  columns: 'auto',
  priceMin: '',
  priceMax: '',
  brand: '',
  hideSellers: '',
  titleIncludes: '',
  exclude: '',
  minRatings: '',
  minStars: '',
  minDiscount: '',
  weightMin: '',
  weightMax: '',
  pages: '3',
};

export interface PrefStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'jarjarmazon:prefs:v2';
const LEGACY_KEY = 'jarjarmazon:prefs:v1';
const MAX_TEXT = 120;

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.slice(0, MAX_TEXT) : fallback;
}

function storageOrUndefined(): PrefStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function loadPrefs(storage: PrefStorage | undefined = storageOrUndefined()): Prefs {
  try {
    let raw = storage?.getItem(KEY) ?? null;
    let legacy = false;

    if (!raw) {
      raw = storage?.getItem(LEGACY_KEY) ?? null;
      legacy = raw !== null;
    }

    if (!raw) {
      return { ...DEFAULT_PREFS };
    }

    const parsed = JSON.parse(raw) as Partial<Prefs>;

    return {
      coupon: parsed.coupon === true,
      onSale: parsed.onSale === true,
      showSponsored: parsed.showSponsored === true,
      hideSeen: parsed.hideSeen === true,
      // v1 shipped before dark mode existed as a default: reset it once on
      // migration, then honor the visitor's saved toggle in v2.
      darkMode: legacy
        ? DEFAULT_PREFS.darkMode
        : typeof parsed.darkMode === 'boolean'
          ? parsed.darkMode
          : DEFAULT_PREFS.darkMode,
      sort: SORT_OPTIONS.has(parsed.sort as SortOption)
        ? (parsed.sort as SortOption)
        : DEFAULT_PREFS.sort,
      columns: COLUMN_OPTIONS.has(parsed.columns as string)
        ? (parsed.columns as ColumnChoice)
        : DEFAULT_PREFS.columns,
      priceMin: text(parsed.priceMin),
      priceMax: text(parsed.priceMax),
      brand: text(parsed.brand),
      hideSellers: text(parsed.hideSellers),
      titleIncludes: text(parsed.titleIncludes),
      exclude: text(parsed.exclude),
      minRatings: text(parsed.minRatings),
      minStars: text(parsed.minStars),
      minDiscount: text(parsed.minDiscount),
      weightMin: text(parsed.weightMin),
      weightMax: text(parsed.weightMax),
      pages: text(parsed.pages, DEFAULT_PREFS.pages) || DEFAULT_PREFS.pages,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(
  prefs: Prefs,
  storage: PrefStorage | undefined = storageOrUndefined(),
): void {
  try {
    storage?.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private mode or a blocked store: filters still work for this page.
  }
}

export type SortOption = 'default' | 'price-asc' | 'price-desc' | 'discount' | 'rating';

export interface CardMetrics {
  /** Sticker price. */
  price: number | null;
  /** Coupon-adjusted price when one can be derived, otherwise the sticker. */
  effective: number | null;
  listPrice: number | null;
  rating: number | null;
  ratings: number | null;
  /** Best discount percentage available (coupon and/or list price). */
  discount: number | null;
  weightMin?: number | null;
  weightMax?: number | null;
  seller?: string;
  brand: string;
  title: string;
}

export interface AttributeFilterState {
  priceMin: number | null;
  priceMax: number | null;
  brand: string;
  hideSellers: string;
  titleIncludes: string;
  exclude: string;
  minRatings: number | null;
  minStars: number | null;
  minDiscount: number | null;
  weightMin: number | null;
  weightMax: number | null;
}

export function emptyFilters(): AttributeFilterState {
  return {
    priceMin: null,
    priceMax: null,
    brand: '',
    hideSellers: '',
    titleIncludes: '',
    exclude: '',
    minRatings: null,
    minStars: null,
    minDiscount: null,
    weightMin: null,
    weightMax: null,
  };
}

export function parsePrice(text: string): number | null {
  const match = text.replace(/,/g, '').match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  return match ? Number.parseFloat(match[1] as string) : null;
}

export function parseRating(text: string): number | null {
  const match =
    text.match(/(\d+(?:\.\d+)?)\s*out of\s*5/i) ?? text.trim().match(/^(\d+(?:\.\d+)?)$/);
  return match ? Number.parseFloat(match[1] as string) : null;
}

export function parseCount(text: string): number | null {
  const match = text.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([KkMm])?/);
  if (!match) {
    return null;
  }

  const value = Number.parseFloat(match[1] as string);
  const unit = (match[2] ?? '').toUpperCase();

  if (unit === 'K') {
    return Math.round(value * 1000);
  }
  if (unit === 'M') {
    return Math.round(value * 1_000_000);
  }
  return value;
}

/**
 * Comma- or pipe-delimited term list: "red, blue, mini" or "red|blue|mini".
 * Terms keep their spaces, so multi-word phrases work
 * ("guitar strings, bass strings").
 */
export function splitTerms(value: string): string[] {
  return value
    .split(/[,|]/)
    .map((term) => term.trim().toLowerCase())
    .filter(Boolean);
}

export function hasActiveFilters(state: AttributeFilterState): boolean {
  return (
    state.priceMin !== null ||
    state.priceMax !== null ||
    state.brand.trim() !== '' ||
    state.hideSellers.trim() !== '' ||
    state.titleIncludes.trim() !== '' ||
    state.exclude.trim() !== '' ||
    state.minRatings !== null ||
    state.minStars !== null ||
    state.minDiscount !== null ||
    state.weightMin !== null ||
    state.weightMax !== null
  );
}

/**
 * Coupon-adjusted price. Understands Amazon's "Coupon price $X", percentage
 * coupons ("Save 10% with coupon", "Clip 8% coupon") and fixed "$5 off" offers.
 * Returns the sticker price when no coupon can be interpreted.
 */
export function effectivePrice(priceText: string, couponText: string): number | null {
  const price = parsePrice(priceText);
  if (price === null) {
    return null;
  }
  if (!couponText) {
    return price;
  }

  const direct = couponText.match(/\bcoupons?\s+price\b\s*\$([\d.,]+)/i);
  if (direct) {
    return Number.parseFloat((direct[1] as string).replace(/,/g, ''));
  }

  const percent =
    couponText.match(/(?:save|clip|extra)\s+(\d+(?:\.\d+)?)\s*%/i) ??
    couponText.match(/(\d+(?:\.\d+)?)\s*%\s*(?:off|with coupon)/i);
  if (percent) {
    return Math.round(price * (1 - Number.parseFloat(percent[1] as string) / 100) * 100) / 100;
  }

  const amount = couponText.match(/\$([\d.,]+)\s*off\b/i);
  if (amount) {
    const value = Number.parseFloat((amount[1] as string).replace(/,/g, ''));
    return Math.max(0, Math.round((price - value) * 100) / 100);
  }

  return price;
}

function couponPercent(text: string): number | null {
  const match =
    text.match(/(?:save|clip|extra)\s+(\d+(?:\.\d+)?)\s*%/i) ??
    text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:off|with coupon)/i);
  return match ? Number.parseFloat(match[1] as string) : null;
}

/**
 * Best visible discount: sale/coupon price against the original, or the
 * coupon's own percentage when no original price is shown.
 */
export function discountPercent(
  priceText: string,
  listPriceText: string,
  couponText: string,
): number | null {
  const price = effectivePrice(priceText, couponText);
  const list = parsePrice(listPriceText);

  const byList =
    price !== null && list !== null && list > price ? (1 - price / list) * 100 : null;
  const byCoupon = couponPercent(couponText);

  const best = Math.max(byList ?? -1, byCoupon ?? -1);
  return best >= 0 ? Math.round(best * 10) / 10 : null;
}

export interface SortableHit {
  price: string;
  effectiveValue?: number | null;
  listPrice: string;
  coupon: string;
  rating: string;
}

function discountOf(hit: SortableHit): number | null {
  const price = effectiveOf(hit);
  const list = parsePrice(hit.listPrice);
  if (price === null || list === null || list <= 0 || price >= list) {
    return null;
  }
  return (list - price) / list;
}

function ratingOf(hit: SortableHit): number | null {
  const value = Number.parseFloat(hit.rating);
  return Number.isFinite(value) ? value : null;
}

function effectiveOf(hit: SortableHit): number | null {
  if (hit.effectiveValue !== undefined) {
    return hit.effectiveValue;
  }
  return effectivePrice(hit.price, hit.coupon);
}

/** Sorts a copy of the hits. Missing values always sort last. */
export function sortHits<T extends SortableHit>(hits: readonly T[], sort: SortOption): T[] {
  if (sort === 'default') {
    return [...hits];
  }

  const score = (hit: T): number | null => {
    if (sort === 'price-asc' || sort === 'price-desc') {
      return effectiveOf(hit);
    }
    return sort === 'discount' ? discountOf(hit) : ratingOf(hit);
  };

  const direction = sort === 'price-asc' ? 1 : -1;

  return [...hits].sort((a, b) => {
    const left = score(a);
    const right = score(b);

    if (left === null && right === null) {
      return 0;
    }
    if (left === null) {
      return 1;
    }
    if (right === null) {
      return -1;
    }

    return (left - right) * direction;
  });
}

export function matchesFilters(metrics: CardMetrics, state: AttributeFilterState): boolean {
  const price = metrics.effective ?? metrics.price;

  if (state.priceMin !== null && (price === null || price < state.priceMin)) {
    return false;
  }
  if (state.priceMax !== null && (price === null || price > state.priceMax)) {
    return false;
  }
  if (state.minRatings !== null && (metrics.ratings === null || metrics.ratings < state.minRatings)) {
    return false;
  }
  if (state.minStars !== null && (metrics.rating === null || metrics.rating < state.minStars)) {
    return false;
  }
  if (
    state.minDiscount !== null &&
    (metrics.discount === null || metrics.discount < state.minDiscount)
  ) {
    return false;
  }

  if (state.weightMin !== null || state.weightMax !== null) {
    const min = metrics.weightMin ?? null;
    const max = metrics.weightMax ?? null;

    if (min === null || max === null) {
      return false;
    }
    if (state.weightMin !== null && max < state.weightMin) {
      return false;
    }
    if (state.weightMax !== null && min > state.weightMax) {
      return false;
    }
  }

  const brand = state.brand.trim().toLowerCase();
  if (brand && !metrics.brand.toLowerCase().includes(brand)) {
    return false;
  }

  const hiddenSellers = splitTerms(state.hideSellers);
  if (hiddenSellers.length > 0) {
    const seller = (metrics.seller ?? metrics.brand).toLowerCase();
    if (hiddenSellers.some((term) => seller.includes(term))) {
      return false;
    }
  }

  const titleTerms = splitTerms(state.titleIncludes);
  const title = metrics.title.toLowerCase();
  if (titleTerms.length > 0 && !titleTerms.some((term) => title.includes(term))) {
    return false;
  }

  const excluded = splitTerms(state.exclude);
  const haystack = metrics.brand.toLowerCase();

  if (excluded.some((term) => haystack.includes(term))) {
    return false;
  }

  return true;
}

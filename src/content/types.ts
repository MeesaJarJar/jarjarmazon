import type { ProductMemory } from './memory';

export interface VariantOption {
  label: string;
  price: number;
}

export interface ProductHit {
  asin: string;
  site?: 'amazon' | 'etsy' | 'ebay' | 'walmart' | 'target' | 'microcenter';
  /** Etsy shop id, used to keep gallery images scoped to the listing's shop. */
  shopId?: string;
  /** Shop/seller name when the site exposes one. */
  seller?: string;
  /** Product video URL when the search card exposes one. */
  videoUrl?: string;
  /** Selectable variants and their prices, when enriched from the PDP. */
  variants?: VariantOption[];
  title: string;
  price: string;
  /** Numeric values computed by the adapter; avoids re-applying Etsy's sale. */
  priceValue?: number | null;
  effectiveValue?: number | null;
  discountValue?: number | null;
  weightMinKg?: number | null;
  weightMaxKg?: number | null;
  weightLabel?: string;
  listPrice: string;
  coupon: string;
  hasCoupon: boolean;
  sponsored: boolean;
  rating: string;
  reviews: string;
  bought: string;
  delivery: string;
  image: string;
  prime: boolean;
  page: number;
  url: string;
  /** Whether this id was already in local memory before the page session. */
  seen?: boolean;
  /** Lowest price this browser has ever observed, formatted for display. */
  lowestSeen?: string;
}

export interface ScanProgress {
  done: number;
  total: number;
  hits: number;
}

export interface ScanResult {
  /** Hits accepted by the scan-time predicate. */
  hits: ProductHit[];
  /** Every deduped product found, before filtering. */
  all: ProductHit[];
  errors: string[];
}

export interface SiteAdapter {
  id: 'amazon' | 'etsy' | 'ebay' | 'walmart' | 'target' | 'microcenter';
  /** Label for the coupon/discount checkbox, e.g. "Has coupon". */
  couponLabel: string;
  /** False when the site's search cards expose no rating data. */
  supportsRatings: boolean;
  /** True when deterministic weight extraction is available for this site. */
  supportsWeight?: boolean;
  /** True when a dedicated seller/shop name is available for filtering. */
  supportsSellers?: boolean;

  isSearchPage(url: URL): boolean;
  isProductPage(url: URL): boolean;
  isBotCheck(doc: Document): boolean;

  /** Where the bar is mounted and mutations are observed. */
  observeRoot(): HTMLElement;
  cardSelector: string;
  collectCards(root?: ParentNode): HTMLElement[];
  scan(root?: ParentNode): { total: number; coupons: number };
  slotOf(card: HTMLElement): HTMLElement | null;
  cardId(card: HTMLElement): string;
  /** Direct children eligible for CSS `order` sorting, or null if unavailable. */
  sortUnits(): HTMLElement[] | null;

  recordProductVisit(memory: ProductMemory): void;
  extractHits(doc: Document, page: number): ProductHit[];
  buildPageUrl(currentUrl: string, page: number): string;
}

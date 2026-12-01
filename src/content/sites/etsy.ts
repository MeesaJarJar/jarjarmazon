import type { ProductMemory } from '../memory';
import { extractWeight } from '../physical';
import { buildPageUrl } from '../scan-pages';
import type { ProductHit, SiteAdapter, VariantOption } from '../types';

const CARD_SELECTOR = 'div.v2-listing-card[data-listing-id]';

function textOf(element: Element | null): string {
  if (!element) {
    return '';
  }
  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll('script, style, noscript, template').forEach((node) => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function collectCards(root: ParentNode = document): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CARD_SELECTOR)];
}

function numberFrom(text: string): number | null {
  const cleaned = text.replace(/[^\d.,]/g, '').replace(/,/g, '');
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) ? value : null;
}

interface EtsyPrices {
  price: number | null;
  listPrice: number | null;
  priceText: string;
  listText: string;
}

function pricesOf(card: HTMLElement): EtsyPrices {
  const valueEls = [...card.querySelectorAll<HTMLElement>('.currency-value')];
  const symbol = textOf(card.querySelector('.currency-symbol')) || '$';

  const values = valueEls
    .map((el) => ({ raw: textOf(el), value: numberFrom(textOf(el)) }))
    .filter((entry): entry is { raw: string; value: number } => entry.value !== null);

  const first = values[0];
  const second = values[1];

  return {
    price: first?.value ?? null,
    listPrice: second?.value ?? null,
    priceText: first ? `${symbol}${first.raw}` : '',
    listText: second ? `${symbol}${second.raw}` : '',
  };
}

function shopOf(card: HTMLElement): string {
  const caption = [...card.querySelectorAll('p')]
    .map((el) => textOf(el))
    .find((text) => /\bBy\s+\S/.test(text));

  const match = caption?.match(/(?:Ad\s*[・·]\s*)?By\s+(.+?)(?:\s+Ad from shop|$)/i);
  return match?.[1]?.trim() ?? '';
}

function discountOf(card: HTMLElement, price: number | null, listPrice: number | null) {
  const percentMatch = textOf(card).match(/\((\d+(?:\.\d+)?)%\s*off\)/i);
  let percent = percentMatch ? Number.parseFloat(percentMatch[1] as string) : null;

  if (percent === null && price !== null && listPrice !== null && listPrice > price) {
    percent = Math.round((1 - price / listPrice) * 100);
  }

  return {
    has: percent !== null,
    label: percent !== null ? `${Math.round(percent)}% off` : '',
    percent,
  };
}

function ratingOf(card: HTMLElement): { rating: string; reviews: string } {
  const alt = textOf(
    card.querySelector('[aria-label*="out of 5" i], [title*="out of 5" i]'),
  );
  const rating =
    alt.match(/([0-9.]+)\s+out of\s+5/i)?.[1] ??
    card.querySelector<HTMLElement>('[aria-label*="out of 5" i]')?.getAttribute('aria-label')?.match(/([0-9.]+)/)?.[1] ??
    '';

  const text = textOf(card);
  const reviewMatch = text.match(/\(([\d,]+)\)(?!\s*%|\s*off)/);

  return { rating, reviews: reviewMatch?.[1]?.replace(/,/g, '') ?? '' };
}

function sponsoredOf(card: HTMLElement): boolean {
  const screenReader = [...card.querySelectorAll('.wt-screen-reader-only')].map((el) => textOf(el));
  if (screenReader.some((text) => /^Ad from (?:shop|Etsy seller)\b/i.test(text))) {
    return true;
  }
  return /\bAd\s*[・·]\s*By\b/i.test(textOf(card));
}

function deliveryOf(card: HTMLElement): string {
  const text = textOf(card);
  const free = text.match(/Free shipping(?:\s+[A-Z][^・]{0,40})?/i);
  if (free) {
    return free[0].slice(0, 140);
  }
  return text.match(/Arrives by[^・]{0,60}/i)?.[0]?.slice(0, 140) ?? '';
}

function videoUrl(card: HTMLElement): string {
  const video = card.querySelector<HTMLVideoElement>('video');
  const raw =
    video?.getAttribute('src') ||
    video?.currentSrc ||
    video?.querySelector('source')?.getAttribute('src') ||
    '';

  try {
    const url = new URL(raw, 'https://www.etsy.com');
    if (url.protocol !== 'https:' || !/(^|\.)etsystatic\.com$/i.test(url.hostname)) {
      return '';
    }
    return url.toString();
  } catch {
    return '';
  }
}

function imageUrl(card: HTMLElement): string {
  const img = card.querySelector<HTMLImageElement>('img');
  const raw = img?.getAttribute('src') ?? '';
  if (!raw) {
    return '';
  }

  try {
    const url = new URL(raw, 'https://www.etsy.com');
    if (url.protocol !== 'https:' || !/(^|\.)etsystatic\.com$/i.test(url.hostname)) {
      return '';
    }
    return url.toString();
  } catch {
    return '';
  }
}

function cardMetrics(card: HTMLElement) {
  const prices = pricesOf(card);
  const title = textOf(card.querySelector('h3, h2, [data-listing-title]'));
  const shop = shopOf(card);
  const { rating, reviews } = ratingOf(card);
  const discount = discountOf(card, prices.price, prices.listPrice);
  const weight = extractWeight(textOf(card));

  return {
    price: prices.price,
    effective: prices.price,
    listPrice: prices.listPrice,
    rating: rating ? Number.parseFloat(rating) : null,
    ratings: reviews ? Number.parseInt(reviews, 10) : null,
    discount: discount.percent === null ? null : Math.round(discount.percent * 10) / 10,
    weightMin: weight?.minKg ?? null,
    weightMax: weight?.maxKg ?? null,
    weightLabel: weight?.label ?? '',
    seller: shop,
    brand: `${shop} ${title}`.replace(/\s+/g, ' ').trim(),
    title,
    prices,
  };
}

function writeDatasets(target: HTMLElement, metrics: ReturnType<typeof cardMetrics>, has: boolean, sponsored: boolean): void {
  target.dataset.jjmCoupon = has ? '1' : '0';
  target.dataset.jjmSponsored = sponsored ? '1' : '0';
  target.dataset.jjmPrice = metrics.price === null ? '' : String(metrics.price);
  target.dataset.jjmEffective = metrics.effective === null ? '' : String(metrics.effective);
  target.dataset.jjmList = metrics.listPrice === null ? '' : String(metrics.listPrice);
  target.dataset.jjmRating = metrics.rating === null ? '' : String(metrics.rating);
  target.dataset.jjmRatings = metrics.ratings === null ? '' : String(metrics.ratings);
  target.dataset.jjmDiscount = metrics.discount === null ? '' : String(metrics.discount);
  target.dataset.jjmWeightMin = metrics.weightMin === null ? '' : String(metrics.weightMin);
  target.dataset.jjmWeightMax = metrics.weightMax === null ? '' : String(metrics.weightMax);
  target.dataset.jjmWeight = metrics.weightLabel;
  target.dataset.jjmSeller = metrics.seller.slice(0, 200);
  target.dataset.jjmBrand = metrics.brand.slice(0, 300);
  target.dataset.jjmTitle = metrics.title.slice(0, 300);
}

function scan(root: ParentNode = document): { total: number; coupons: number } {
  const cards = collectCards(root);
  let coupons = 0;

  for (const card of cards) {
    const metrics = cardMetrics(card);
    const discount = discountOf(card, metrics.price, metrics.listPrice);
    const sponsored = sponsoredOf(card);
    const slot = card.closest<HTMLElement>('li') ?? card;

    writeDatasets(card, metrics, discount.has, sponsored);
    writeDatasets(slot, metrics, discount.has, sponsored);

    if (discount.has) {
      coupons += 1;
    }
  }

  return { total: cards.length, coupons };
}

function recordProductVisit(memory: ProductMemory): void {
  const id = window.location.pathname.match(/\/listing\/(\d+)/)?.[1] ?? '';
  if (!/^\d{6,20}$/.test(id)) {
    return;
  }

  const title = textOf(document.querySelector('h1')).slice(0, 300) || id;
  const priceText = textOf(document.querySelector('.currency-value'));
  const price = numberFrom(priceText);

  memory.record({ asin: id, title, price, effective: price });
}

function extractHits(doc: Document, page: number): ProductHit[] {
  const hits: ProductHit[] = [];

  for (const card of collectCards(doc)) {
    const id = card.getAttribute('data-listing-id')?.trim() ?? '';
    if (!/^\d{6,20}$/.test(id)) {
      continue;
    }

    const metrics = cardMetrics(card);
    const discount = discountOf(card, metrics.price, metrics.listPrice);

    hits.push({
      asin: id,
      site: 'etsy',
      shopId: card.getAttribute('data-shop-id') ?? '',
      title: metrics.title.slice(0, 220) || id,
      seller: metrics.seller,
      price: metrics.prices.priceText.slice(0, 40),
      priceValue: metrics.price,
      effectiveValue: metrics.price,
      discountValue: metrics.discount,
      weightMinKg: metrics.weightMin,
      weightMaxKg: metrics.weightMax,
      weightLabel: metrics.weightLabel,
      videoUrl: videoUrl(card),
      listPrice: metrics.prices.listText.slice(0, 40),
      coupon: discount.has ? discount.label : '',
      hasCoupon: discount.has,
      sponsored: sponsoredOf(card),
      rating: metrics.rating === null ? '' : String(metrics.rating),
      reviews: metrics.ratings === null ? '' : String(metrics.ratings),
      bought: '',
      delivery: deliveryOf(card),
      image: imageUrl(card),
      prime: false,
      page,
      url: `https://www.etsy.com/listing/${id}`,
    });
  }

  return hits;
}

/**
 * Etsy renders variation selects with prices in the option labels:
 * "200-400g/2 oz — 7 oz ($37.55)".
 */
export function parseVariants(doc: Document): VariantOption[] {
  const variants: VariantOption[] = [];
  const seen = new Set<string>();

  for (const select of doc.querySelectorAll<HTMLSelectElement>(
    'select[id^="variation-selector-"]',
  )) {
    for (const option of [...select.options]) {
      if (!option.value) {
        continue;
      }

      const text = (option.textContent ?? '').replace(/\s+/g, ' ').trim();
      const match = text.match(/^(.*?)\s*\(\s*\$\s*([\d.,]+)\s*\)\s*$/);
      if (!match) {
        continue;
      }

      const label = (match[1] as string).trim();
      const price = Number.parseFloat((match[2] as string).replace(/,/g, ''));
      const key = `${label}|${price}`;

      if (!label || !Number.isFinite(price) || seen.has(key)) {
        continue;
      }

      seen.add(key);
      variants.push({ label, price });

      if (variants.length >= 24) {
        return variants;
      }
    }
  }

  return variants;
}

export const etsySite: SiteAdapter = {
  id: 'etsy',
  couponLabel: 'Has discount',
  supportsRatings: false,
  supportsWeight: true,
  supportsSellers: true,

  isSearchPage: (url) =>
    url.pathname === '/search' ||
    url.pathname.startsWith('/search/') ||
    url.pathname.startsWith('/market/') ||
    url.pathname.startsWith('/c/') ||
    url.pathname.startsWith('/shop/'),
  isProductPage: (url) => /^\/listing\/\d+/.test(url.pathname),
  isBotCheck: (doc) =>
    /\b(captcha|just a moment|access denied|attention required)\b/i.test(doc.title) ||
    doc.querySelector('#challenge-form, iframe[src*="captcha" i], .g-recaptcha') !== null,

  observeRoot: () =>
    document.querySelector<HTMLElement>(
      '[data-search-results-region], [data-search-results], [data-search-results-container]',
    ) ??
    document.querySelector<HTMLElement>('#search-results')?.parentElement ??
    document.body,
  cardSelector: CARD_SELECTOR,
  collectCards,
  scan,
  slotOf: (card) => card.closest<HTMLElement>('li'),
  cardId: (card) => card.getAttribute('data-listing-id') ?? '',

  sortUnits: () => {
    const grid =
      document.querySelector<HTMLElement>('[data-results-grid-container]') ??
      document.querySelector<HTMLElement>('#search-results');
    if (!grid) {
      return null;
    }
    return [...grid.children].filter(
      (child): child is HTMLElement => child instanceof HTMLElement,
    );
  },

  recordProductVisit,
  extractHits,
  buildPageUrl,
};

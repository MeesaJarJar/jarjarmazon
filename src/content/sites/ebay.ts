import type { ProductMemory } from '../memory';
import type { ProductHit, SiteAdapter } from '../types';

const CARD_SELECTOR = 'li.s-card, li.s-item';

function textOf(element: Element | null): string {
  if (!element) {
    return '';
  }
  const clone = element.cloneNode(true) as Element;
  clone
    .querySelectorAll(
      'script, style, noscript, template, .clipped, .sr-only, [class*="clipped"], [class*="sr-only"]',
    )
    .forEach((node) => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function idOf(card: HTMLElement): string {
  for (const anchor of card.querySelectorAll<HTMLAnchorElement>('a[href*="/itm/"]')) {
    const match = (anchor.getAttribute('href') ?? '').match(/\/itm\/(\d{6,})/);
    if (match) {
      return match[1] as string;
    }
  }
  const dataId = card.getAttribute('data-listingid') ?? '';
  return /^\d{6,}$/.test(dataId) ? dataId : '';
}

function isPlaceholder(card: HTMLElement): boolean {
  return /shop on ebay/i.test(textOf(card.querySelector('.s-card__title, .s-item__title')));
}

function collectCards(root: ParentNode = document): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CARD_SELECTOR)].filter(
    (card) => !isPlaceholder(card) && idOf(card) !== '',
  );
}

interface EbayMetrics {
  price: number | null;
  effective: number | null;
  listPrice: number | null;
  rating: number | null;
  ratings: number | null;
  discount: number | null;
  brand: string;
  title: string;
  priceText: string;
  listText: string;
  delivery: string;
  hasDiscount: boolean;
  discountLabel: string;
}

function metricsOf(card: HTMLElement): EbayMetrics {
  const text = textOf(card);
  const title = textOf(card.querySelector('.s-card__title, .s-item__title'));
  const priceText = textOf(card.querySelector('.s-card__price, .s-item__price'));

  const priceMatch = priceText.replace(/,/g, '').match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  const price = priceMatch ? Number.parseFloat(priceMatch[1] as string) : null;

  const listMatch =
    text.match(/\bwas\s+\$\s*([\d.,]+)/i) ??
    text.match(/strikethrough[^$]{0,20}\$\s*([\d.,]+)/i);
  const listPrice = listMatch
    ? Number.parseFloat((listMatch[1] as string).replace(/,/g, ''))
    : null;

  let percent = Number.parseFloat(
    text.match(/(\d+(?:\.\d+)?)\s*%\s*off/i)?.[1] ?? '',
  );
  if (!Number.isFinite(percent) && price !== null && listPrice !== null && listPrice > price) {
    percent = Math.round((1 - price / listPrice) * 100);
  }
  if (!Number.isFinite(percent)) {
    percent = Number.NaN;
  }

  const ratingMatch = text.match(/([0-9.]+)\s+out of\s+5\s+stars/i);
  const ratingsMatch =
    text.match(/([\d,]+)\s+product ratings?/i) ?? text.match(/([\d,]+)\s+ratings?/i);

  const sellerMatch = text.match(/([A-Za-z0-9_.-]{2,})\s+\d+(?:\.\d+)?%\s+positive/i);
  const deliveryMatch = text.match(
    /(Free (?:delivery|shipping|returns)|Paid (?:delivery|shipping)|\$\s?[\d.,]+\s+(?:delivery|shipping))/i,
  );

  const hasDiscount = Number.isFinite(percent);

  return {
    price,
    effective: price,
    listPrice,
    rating: ratingMatch ? Number.parseFloat(ratingMatch[1] as string) : null,
    ratings: ratingsMatch ? Number.parseInt((ratingsMatch[1] as string).replace(/,/g, ''), 10) : null,
    discount: hasDiscount ? Math.round((percent as number) * 10) / 10 : null,
    brand: `${sellerMatch?.[1] ?? ''} ${title}`.replace(/\s+/g, ' ').trim(),
    title,
    priceText: price !== null ? `$${price.toFixed(2)}` : '',
    listText: listPrice !== null ? `$${listPrice.toFixed(2)}` : '',
    delivery: deliveryMatch?.[1] ?? '',
    hasDiscount,
    discountLabel: hasDiscount ? `${Math.round(percent as number)}% off` : '',
  };
}

function writeDatasets(target: HTMLElement, metrics: EbayMetrics): void {
  target.dataset.jjmCoupon = metrics.hasDiscount ? '1' : '0';
  target.dataset.jjmSponsored = /\bsponsored\b/i.test(textOf(target)) ? '1' : '0';
  target.dataset.jjmPrice = metrics.price === null ? '' : String(metrics.price);
  target.dataset.jjmEffective = metrics.effective === null ? '' : String(metrics.effective);
  target.dataset.jjmList = metrics.listPrice === null ? '' : String(metrics.listPrice);
  target.dataset.jjmRating = metrics.rating === null ? '' : String(metrics.rating);
  target.dataset.jjmRatings = metrics.ratings === null ? '' : String(metrics.ratings);
  target.dataset.jjmDiscount = metrics.discount === null ? '' : String(metrics.discount);
  target.dataset.jjmBrand = metrics.brand.slice(0, 300);
  target.dataset.jjmTitle = metrics.title.slice(0, 300);
}

function scan(root: ParentNode = document): { total: number; coupons: number } {
  const cards = collectCards(root);
  let coupons = 0;

  for (const card of cards) {
    const metrics = metricsOf(card);
    writeDatasets(card, metrics);
    if (metrics.hasDiscount) {
      coupons += 1;
    }
  }

  return { total: cards.length, coupons };
}

function recordProductVisit(memory: ProductMemory): void {
  const id = window.location.pathname.match(/\/itm\/(\d{6,})/)?.[1] ?? '';
  if (!id) {
    return;
  }

  const title =
    textOf(document.querySelector('h1.x-item-title__mainTitle, h1')).slice(0, 300) || id;
  const priceText = textOf(
    document.querySelector('.x-price-primary, .x-bin-price__content, [data-testid="x-price-primary"]'),
  );
  const match = priceText.replace(/,/g, '').match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  const price = match ? Number.parseFloat(match[1] as string) : null;

  memory.record({ asin: id, title, price, effective: price });
}

function imageUrl(card: HTMLElement): string {
  const img = card.querySelector<HTMLImageElement>('img');
  const raw =
    img?.getAttribute('data-defer-load') ||
    img?.getAttribute('data-src') ||
    img?.getAttribute('src') ||
    '';
  if (!raw) {
    return '';
  }

  try {
    const url = new URL(raw, 'https://www.ebay.com');
    if (url.protocol !== 'https:' || !/(^|\.)ebayimg\.com$/i.test(url.hostname)) {
      return '';
    }
    // Normalise to a useful preview size (cards often defer an s-l140).
    url.pathname = url.pathname.replace(/\/s-l\d+\.(jpg|jpeg|webp|png)$/i, '/s-l500.$1');
    return url.toString();
  } catch {
    return '';
  }
}

function extractHits(doc: Document, page: number): ProductHit[] {
  const hits: ProductHit[] = [];

  for (const card of collectCards(doc)) {
    const id = idOf(card);
    if (!id) {
      continue;
    }

    const metrics = metricsOf(card);

    hits.push({
      asin: id,
      site: 'ebay',
      title: metrics.title.slice(0, 220) || id,
      price: metrics.priceText,
      priceValue: metrics.price,
      effectiveValue: metrics.effective,
      discountValue: metrics.discount,
      listPrice: metrics.listText,
      coupon: metrics.discountLabel,
      hasCoupon: metrics.hasDiscount,
      sponsored: /\bsponsored\b/i.test(textOf(card)),
      rating: metrics.rating === null ? '' : String(metrics.rating),
      reviews: metrics.ratings === null ? '' : String(metrics.ratings),
      bought: '',
      delivery: metrics.delivery.slice(0, 140),
      image: imageUrl(card),
      prime: false,
      page,
      url: `https://www.ebay.com/itm/${id}`,
    });
  }

  return hits;
}

function buildPageUrl(currentUrl: string, page: number): string {
  const url = new URL(currentUrl);
  url.searchParams.set('_pgn', String(page));
  url.searchParams.delete('page');
  return url.toString();
}

export const ebaySite: SiteAdapter = {
  id: 'ebay',
  couponLabel: 'Has discount',
  supportsRatings: true,

  isSearchPage: (url) => url.pathname.startsWith('/sch/'),
  isProductPage: (url) => /^\/itm\/\d+/.test(url.pathname),
  isBotCheck: (doc) =>
    /\b(pardon our interruption|access denied|captcha|verify yourself|just a moment)\b/i.test(
      doc.title,
    ) || doc.querySelector('#challenge-form, .g-recaptcha') !== null,

  observeRoot: () =>
    document.querySelector<HTMLElement>('#srp-river-results, .srp-results, .srp-main') ??
    document.body,
  cardSelector: CARD_SELECTOR,
  collectCards,
  scan,
  slotOf: (card) => card,
  cardId: (card) => idOf(card),

  sortUnits: () => {
    const grid = document.querySelector<HTMLElement>('ul.srp-results, .srp-results');
    if (!grid) {
      return null;
    }
    return [...grid.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && child.matches(CARD_SELECTOR),
    );
  },

  recordProductVisit,
  extractHits,
  buildPageUrl,
};

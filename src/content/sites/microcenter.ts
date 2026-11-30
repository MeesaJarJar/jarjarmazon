import type { ProductMemory } from '../memory';
import { buildPageUrl } from '../scan-pages';
import type { ProductHit, SiteAdapter } from '../types';

const CARD_SELECTOR = 'li.product_wrapper';

function textOf(element: Element | null): string {
  if (!element) {
    return '';
  }
  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll('script, style, noscript, template').forEach((node) => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function collectCards(root: ParentNode = document): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CARD_SELECTOR)].filter(
    (card) => card.querySelector('a[href*="/product/"]') !== null,
  );
}

function productLink(card: HTMLElement): HTMLAnchorElement | null {
  return card.querySelector<HTMLAnchorElement>('a[href*="/product/"]');
}

function idOf(card: HTMLElement): string {
  const href = productLink(card)?.getAttribute('href') ?? '';
  return href.match(/\/product\/(\d+)/)?.[1] ?? '';
}

interface MicroMetrics {
  price: number | null;
  listPrice: number | null;
  discount: number | null;
  rating: number | null;
  ratings: number | null;
  title: string;
  sponsored: boolean;
  delivery: string;
  hasDiscount: boolean;
  discountLabel: string;
}

function metricsOf(card: HTMLElement): MicroMetrics {
  const text = textOf(card);
  const linkText = textOf(card.querySelector('a[class*="ProductLink_"]'));
  const title = linkText.split(';')[0]?.trim() || textOf(card.querySelector('h2, h3'));

  const priceText = textOf(card.querySelector('.price')) || text;
  const priceMatch = priceText.replace(/,/g, '').match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  const price = priceMatch ? Number.parseFloat(priceMatch[1] as string) : null;

  const listMatch = text.match(/(?:was|save)\s*\$\s*([\d.,]+)/i);
  const listPrice = listMatch
    ? Number.parseFloat((listMatch[1] as string).replace(/,/g, ''))
    : null;

  let discount: number | null = null;
  if (price !== null && listPrice !== null && listPrice > price) {
    discount = Math.round((1 - price / listPrice) * 1000) / 10;
  }

  const ratingLabel = card
    .querySelector('[aria-label*="out of 5 stars"]')
    ?.getAttribute('aria-label');
  const ratingMatch = ratingLabel?.match(/([0-9.]+)\s+out of 5 stars/i);
  const reviewsMatch = ratingLabel?.match(/([\d,]+)\s+reviews?/i);

  const deliveryMatch = text.match(
    /(USUALLY SHIPS[^.]{0,40}|FREE SHIPPING|In stock[^.]{0,30}|Pickup[^.]{0,30})/i,
  );

  return {
    price,
    listPrice,
    discount,
    rating: ratingMatch ? Number.parseFloat(ratingMatch[1] as string) : null,
    ratings: reviewsMatch ? Number.parseInt((reviewsMatch[1] as string).replace(/,/g, ''), 10) : null,
    title,
    sponsored: /\bsponsored\b/i.test(text),
    delivery: deliveryMatch?.[1] ?? '',
    hasDiscount: discount !== null,
    discountLabel: discount !== null ? `${Math.round(discount)}% off` : '',
  };
}

function scan(root: ParentNode = document): { total: number; coupons: number } {
  const cards = collectCards(root);
  let coupons = 0;

  for (const card of cards) {
    const metrics = metricsOf(card);
    card.dataset.jjmCoupon = metrics.hasDiscount ? '1' : '0';
    card.dataset.jjmSponsored = metrics.sponsored ? '1' : '0';
    card.dataset.jjmPrice = metrics.price === null ? '' : String(metrics.price);
    card.dataset.jjmEffective = metrics.price === null ? '' : String(metrics.price);
    card.dataset.jjmList = metrics.listPrice === null ? '' : String(metrics.listPrice);
    card.dataset.jjmRating = metrics.rating === null ? '' : String(metrics.rating);
    card.dataset.jjmRatings = metrics.ratings === null ? '' : String(metrics.ratings);
    card.dataset.jjmDiscount = metrics.discount === null ? '' : String(metrics.discount);
    card.dataset.jjmBrand = metrics.title.slice(0, 300);
    card.dataset.jjmTitle = metrics.title.slice(0, 300);
    if (metrics.hasDiscount) {
      coupons += 1;
    }
  }

  return { total: cards.length, coupons };
}

function imageUrl(card: HTMLElement): string {
  const img = card.querySelector<HTMLImageElement>('img');
  const raw = img?.getAttribute('src') ?? '';
  if (!raw) {
    return '';
  }
  try {
    const url = new URL(raw, 'https://www.microcenter.com');
    if (url.protocol !== 'https:' || !/(^|\.)microcenter\.com$/i.test(url.hostname)) {
      return '';
    }
    return url.toString();
  } catch {
    return '';
  }
}

function recordProductVisit(memory: ProductMemory): void {
  const id = window.location.pathname.match(/\/product\/(\d+)/)?.[1] ?? '';
  if (!id) {
    return;
  }

  const title = textOf(document.querySelector('h1')).slice(0, 300) || id;
  const priceText = textOf(document.querySelector('.price, #pricing, [itemprop="price"]'));
  const match = priceText.replace(/,/g, '').match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  const price = match ? Number.parseFloat(match[1] as string) : null;

  memory.record({ asin: id, title, price, effective: price });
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
      site: 'microcenter',
      title: metrics.title.slice(0, 220) || id,
      price: metrics.price === null ? '' : `$${metrics.price.toFixed(2)}`,
      priceValue: metrics.price,
      effectiveValue: metrics.price,
      discountValue: metrics.discount,
      listPrice: metrics.listPrice === null ? '' : `$${metrics.listPrice.toFixed(2)}`,
      coupon: metrics.discountLabel,
      hasCoupon: metrics.hasDiscount,
      sponsored: metrics.sponsored,
      rating: metrics.rating === null ? '' : String(metrics.rating),
      reviews: metrics.ratings === null ? '' : String(metrics.ratings),
      bought: '',
      delivery: metrics.delivery.slice(0, 140),
      image: imageUrl(card),
      prime: false,
      page,
      url: `https://www.microcenter.com/product/${id}`,
    });
  }

  return hits;
}

export const microcenterSite: SiteAdapter = {
  id: 'microcenter',
  couponLabel: 'Has discount',
  supportsRatings: true,

  isSearchPage: (url) => url.pathname.toLowerCase().includes('/search/'),
  isProductPage: (url) => url.pathname.startsWith('/product/'),
  isBotCheck: (doc) =>
    /\b(access denied|captcha|verify yourself|blocked)\b/i.test(doc.title),

  observeRoot: () =>
    document.querySelector<HTMLElement>('article.products, main') ?? document.body,
  cardSelector: CARD_SELECTOR,
  collectCards,
  scan,
  slotOf: () => null,
  cardId: idOf,
  sortUnits: () => null,

  recordProductVisit,
  extractHits,
  buildPageUrl,
};

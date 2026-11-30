import {
  CARD_SELECTOR,
  collectCards,
  couponLabel,
  hasCoupon,
  isBotCheckPage,
  isProductPage,
  isSearchResultsPage,
  isSponsored,
  scan,
} from '../amazon';
import { discountPercent, effectivePrice, parsePrice } from '../filters';
import type { ProductMemory } from '../memory';
import { buildPageUrl } from '../scan-pages';
import type { ProductHit, SiteAdapter } from '../types';

function textOf(element: Element | null): string {
  if (!element) {
    return '';
  }
  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll('script, style, noscript, template').forEach((node) => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function imageUrl(card: HTMLElement): string {
  const img =
    card.querySelector<HTMLImageElement>('img.s-image') ??
    card.querySelector<HTMLImageElement>('img');
  const raw = img?.getAttribute('src') ?? '';
  if (!raw) {
    return '';
  }

  try {
    const url = new URL(raw, 'https://www.amazon.com');
    if (
      url.protocol !== 'https:' ||
      !/(^|\.)(media-amazon\.com|images-amazon\.com)$/i.test(url.hostname)
    ) {
      return '';
    }
    return url.toString();
  } catch {
    return '';
  }
}

function ratingOf(card: HTMLElement): { rating: string; reviews: string } {
  const alt = textOf(card.querySelector('.a-icon-alt'));
  const rating = alt.match(/([0-9.]+)\s+out of\s+5/i)?.[1] ?? '';

  let reviews = textOf(
    card.querySelector(
      'a[href*="#customerReviews"] .s-underline-text, a[href*="#customerReviews"] span',
    ),
  ).replace(/[^\d.,KkMm]/g, '');

  if (!reviews) {
    reviews = textOf(card).match(/\(([\d,]+)\)/)?.[1] ?? '';
  }

  return { rating, reviews: reviews.slice(0, 12) };
}

export function extractHits(doc: Document, page: number): ProductHit[] {
  const hits: ProductHit[] = [];

  for (const card of collectCards(doc)) {
    const asin = card.getAttribute('data-asin')?.trim() ?? '';
    if (!/^[A-Za-z0-9]{10,14}$/.test(asin)) {
      continue;
    }

    const price =
      textOf(card.querySelector('.a-price .a-offscreen')) || textOf(card.querySelector('.a-price'));
    const listPrice = textOf(card.querySelector('.a-text-price .a-offscreen'));
    const { rating, reviews } = ratingOf(card);
    const cardText = textOf(card);
    const cardHasCoupon = hasCoupon(card);
    const couponText = cardHasCoupon ? couponLabel(card) : '';

    const bought = cardText.match(/\b\d[\d.,]*\s*[KkMm]?\+?\s*bought in past month\b/i)?.[0] ?? '';
    const deliveryText =
      textOf(card.querySelector('[data-cy="delivery-recipe"]')) ||
      textOf(card.querySelector('.udm-primary-delivery-message'));

    const delivery =
      deliveryText.match(/(?:FREE|Or fastest)\s+delivery[^|]{0,110}/i)?.[0] ??
      (/\bdelivery\b/i.test(deliveryText) ? deliveryText.slice(0, 140) : '');

    hits.push({
      asin,
      site: 'amazon',
      title: textOf(card.querySelector('h2')).slice(0, 220) || asin,
      price: price.slice(0, 40),
      priceValue: parsePrice(price),
      effectiveValue: effectivePrice(price, couponText),
      discountValue: discountPercent(price, listPrice, couponText),
      listPrice: listPrice.slice(0, 40),
      coupon: couponText,
      hasCoupon: cardHasCoupon,
      sponsored: isSponsored(card),
      rating,
      reviews,
      bought: bought.slice(0, 60),
      delivery: delivery.slice(0, 140),
      image: imageUrl(card),
      prime: card.querySelector('.s-prime, .a-icon-prime, [aria-label*="Prime" i]') !== null,
      page,
      url: `https://www.amazon.com/dp/${asin}`,
    });
  }

  return hits;
}

function recordProductVisit(memory: ProductMemory): void {
  const url = new URL(window.location.href);
  const asin =
    document.querySelector<HTMLInputElement>('#ASIN')?.value?.trim() ||
    url.pathname.match(/\/(?:dp|gp\/product)\/([A-Za-z0-9]{10})/)?.[1] ||
    '';

  if (!/^[A-Za-z0-9]{10,14}$/.test(asin)) {
    return;
  }

  const title =
    (document.querySelector('#productTitle')?.textContent ?? '').replace(/\s+/g, ' ').trim() ||
    asin;

  const priceText =
    (document.querySelector('#corePrice_feature_div .a-price .a-offscreen')?.textContent ??
      document.querySelector('#corePriceDisplay_desktop_feature_div .a-price .a-offscreen')
        ?.textContent ??
      document.querySelector('.a-price .a-offscreen')?.textContent ??
      '').trim();

  const couponText = couponLabel(document.body);
  const price = parsePrice(priceText);

  memory.record({ asin, title, price, effective: effectivePrice(priceText, couponText) });
}

export const amazonSite: SiteAdapter = {
  id: 'amazon',
  couponLabel: 'Has coupon',
  supportsRatings: true,

  isSearchPage: isSearchResultsPage,
  isProductPage,
  isBotCheck: isBotCheckPage,

  observeRoot: () => document.querySelector<HTMLElement>('#search') ?? document.body,
  cardSelector: CARD_SELECTOR,
  collectCards,
  scan,
  slotOf: (card) => card.closest<HTMLElement>('li.a-carousel-card'),
  cardId: (card) => card.getAttribute('data-asin') ?? '',

  sortUnits: () => {
    const slot = document.querySelector<HTMLElement>('.s-main-slot');
    if (!slot) {
      return null;
    }
    const children = [...slot.children] as HTMLElement[];
    const cards = children.filter((child) => child.matches(CARD_SELECTOR));
    return cards.length === children.length && cards.length > 0 ? cards : null;
  },

  recordProductVisit,
  extractHits,
  buildPageUrl,
};

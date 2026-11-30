import {
  discountPercent,
  effectivePrice,
  parseCount,
  parsePrice,
  parseRating,
  type CardMetrics,
} from './filters';

export const CARD_SELECTOR = 'div[data-component-type="s-search-result"][data-asin]';

/**
 * Amazon also renders product tiles in carousels (sponsored brand rows,
 * "New arrivals", comparison strips). Those tiles are not
 * `s-search-result` components, so they must be collected separately or they
 * stay visible when the coupon filter is on.
 */
export const CAROUSEL_SLOT_SELECTOR = 'li.a-carousel-card';
const ASIN_SELECTOR = '[data-asin]:not([data-asin=""])';
const EMPTY_WIDGET_ATTRIBUTE = 'data-jjm-empty-widget';

/**
 * Live Amazon markup uses the same `s-coupon-*` classes for genuine clip
 * coupons and for "Extra X% off when you subscribe" promos, so class-name
 * matches alone are not a reliable signal. Only coupon-specific markers are
 * listed here; the text patterns below discriminate the rest.
 */
const COUPON_SELECTORS = [
  '.s-coupon-trigger',
  '[data-csa-c-content-id*="coupon" i]',
  '[data-csa-c-item-id*="coupon" i]',
  '[aria-label*="coupon" i]',
] as const;

const ARIA_HIDDEN_SELECTOR = '[aria-hidden="true"]';

const COUPON_TEXT_PATTERNS = [
  /\bcoupons?\s+price\b/i,
  /\bwith coupons?\b/i,
  /\bcoupons? applied\b/i,
  /\bcoupons?\s*:/i,
  /\b(apply|clip|claim|redeem)\b[^.]{0,40}\bcoupons?\b/i,
  /\bcoupons?\b[^.]{0,40}\b(save|saves|applied|available|off|discount)\b/i,
  /\b(save|extra|off)\b[^.]{0,40}\bcoupons?\b/i,
] as const;

/**
 * Amazon hides assistive-only content with aria-hidden. Coupon signals in
 * those subtrees must not count, or visually coupon-free cards would be shown.
 */
function isAriaHidden(element: Element): boolean {
  return element.closest(ARIA_HIDDEN_SELECTOR) !== null;
}

function textOf(element: Element | null): string {
  if (!element) {
    return '';
  }

  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll('script, style, noscript, template').forEach((node) => node.remove());

  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Returns the on-card coupon wording, for display and price interpretation.
 * Falls back to the sentence fragment around the word "coupon".
 */
export function couponLabel(card: HTMLElement): string {
  const couponComponent = textOf(card.querySelector('[data-component-type="s-coupon-component"]'));
  const priceLabel = couponComponent.match(/\bcoupons?\s+price\b[^$]{0,20}\$[\d.,]+/i)?.[0];
  if (priceLabel) {
    return priceLabel
      .replace(/\s+/g, ' ')
      .replace(/(\bprice)\s*(\$)/i, '$1 $2')
      .trim();
  }

  const selectors = ['.s-coupon-unclipped', '.s-coupon-trigger', '[class*="coupon" i]'];

  for (const selector of selectors) {
    for (const element of card.querySelectorAll(selector)) {
      if (isAriaHidden(element)) {
        continue;
      }
      const label = textOf(element);
      if (label && /\bcoupons?\b/i.test(label)) {
        return label.slice(0, 140);
      }
    }
  }

  const sentence = textOf(card).match(/.{0,40}\bcoupons?\b.{0,60}/i)?.[0];
  return (sentence ?? 'Coupon').trim().slice(0, 140);
}

/**
 * Numeric fields used by the price / brand / rating post-filters. All values
 * are null when Amazon does not show the datum, so a filter that needs it can
 * exclude the card instead of guessing.
 */
export function cardMetrics(card: HTMLElement): CardMetrics {
  const priceText =
    textOf(card.querySelector('.a-price .a-offscreen')) || textOf(card.querySelector('.a-price'));
  const listPriceText = textOf(card.querySelector('.a-text-price .a-offscreen'));
  const couponText = hasCoupon(card) ? couponLabel(card) : '';
  const ratingText = textOf(card.querySelector('.a-icon-alt'));
  const reviewsText =
    textOf(card.querySelector('a[href*="#customerReviews"] .s-underline-text')) ||
    textOf(card.querySelector('a[href*="#customerReviews"] span'));

  const fallbackReviews = textOf(card).match(/\(\s*([\d,.]+)\s*([KkMm])?\s*\)/);
  const reviews = fallbackReviews ? `${fallbackReviews[1] ?? ''}${fallbackReviews[2] ?? ''}` : '';
  const brandLine = textOf(
    card.querySelector('[data-cy="brand-recipe"], .a-size-base-plus.a-color-base'),
  );
  const title = textOf(card.querySelector('h2'));

  return {
    price: parsePrice(priceText),
    effective: effectivePrice(priceText, couponText),
    listPrice: parsePrice(listPriceText),
    rating: parseRating(ratingText),
    ratings: parseCount(reviewsText || reviews),
    discount: discountPercent(priceText, listPriceText, couponText),
    brand: `${brandLine} ${title}`.replace(/\s+/g, ' ').trim(),
    title,
  };
}

function normalizedText(card: HTMLElement): string {
  const clone = card.cloneNode(true) as HTMLElement;

  if (clone.matches(ARIA_HIDDEN_SELECTOR)) {
    return '';
  }

  clone
    .querySelectorAll(`${ARIA_HIDDEN_SELECTOR}, script, style, noscript, template`)
    .forEach((element) => element.remove());

  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Returns true when a result card contains an observable coupon offer.
 *
 * Cheap DOM signals are checked first. A text fallback catches layouts without
 * stable coupon class names, while requiring an action word near "coupon" so a
 * product titled "Coupon Organizer" is not mistaken for a coupon offer.
 */
export function hasCoupon(card: HTMLElement): boolean {
  for (const selector of COUPON_SELECTORS) {
    for (const element of card.querySelectorAll(selector)) {
      if (!isAriaHidden(element)) {
        return true;
      }
    }
  }

  const text = normalizedText(card);
  return COUPON_TEXT_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Product tiles inside carousel slots, reduced to the outermost asin-bearing
 * element per slot so wrappers and nested duplicates are not counted twice.
 */
function carouselTiles(root: ParentNode): HTMLElement[] {
  const tiles: HTMLElement[] = [];

  for (const slot of root.querySelectorAll<HTMLElement>(CAROUSEL_SLOT_SELECTOR)) {
    for (const element of slot.querySelectorAll<HTMLElement>(ASIN_SELECTOR)) {
      let ancestor = element.parentElement;
      let nested = false;

      while (ancestor && ancestor !== slot) {
        if (ancestor.matches(ASIN_SELECTOR)) {
          nested = true;
          break;
        }
        ancestor = ancestor.parentElement;
      }

      if (!nested) {
        tiles.push(element);
      }
    }
  }

  return tiles;
}

const SPONSORED_SELECTORS = [
  '.puis-sponsored-label-text',
  '.s-sponsored-label-text',
  '.s-sponsored-label-info',
  '[data-component-type="sp-sponsored-result"]',
] as const;

/**
 * Sponsored results are marked with `.AdHolder` (on the card itself for the
 * main grid, on the widget for sponsored brand carousels) or with an explicit
 * "Sponsored" label. Carousel tiles inherit the widget's marker.
 */
export function isSponsored(card: HTMLElement): boolean {
  if (card.matches('.AdHolder')) {
    return true;
  }

  if (card.closest('.AdHolder')) {
    return true;
  }

  for (const selector of SPONSORED_SELECTORS) {
    for (const element of card.querySelectorAll(selector)) {
      if (!isAriaHidden(element) && /\bsponsored\b/i.test(element.textContent ?? '')) {
        return true;
      }
    }
  }

  return false;
}

export function collectCards(root: ParentNode = document): HTMLElement[] {
  const cards = new Set<HTMLElement>(root.querySelectorAll<HTMLElement>(CARD_SELECTOR));

  for (const tile of carouselTiles(root)) {
    cards.add(tile);
  }

  return [...cards];
}

/**
 * Marks whole promotional blocks, including ones with no product tiles at all
 * (brand-logo strips, footer ad units). Amazon marks these with `.AdHolder`
 * and/or an ad-feedback "Sponsored" label whose class does not contain the
 * word "sponsored".
 */
export function markSponsoredBlocks(root: ParentNode = document): void {
  for (const holder of root.querySelectorAll<HTMLElement>('.AdHolder')) {
    if (holder.matches('#search, .s-main-slot')) {
      continue;
    }
    holder.dataset.jjmSponsored = '1';
  }

  for (const label of root.querySelectorAll<HTMLElement>('[class*="ad-feedback-text" i]')) {
    if (isAriaHidden(label)) {
      continue;
    }

    const block = label.closest<HTMLElement>(
      '.s-widget, .s-result-item, [cel_widget_id], li.a-carousel-card',
    );

    if (block && !block.matches('#search, .s-main-slot')) {
      block.dataset.jjmSponsored = '1';
    }
  }

  // Wide product-ad units have an empty data-asin/data-component-type and no
  // AdHolder marker; their content simply begins with the word "Sponsored".
  // Skip blocks that hold organic product tiles so a mixed container is safe.
  for (const block of root.querySelectorAll<HTMLElement>('.s-widget, .s-result-item')) {
    if (block.matches('#search, .s-main-slot')) {
      continue;
    }
    if (!/^sponsored\b/i.test((block.textContent ?? '').trimStart())) {
      continue;
    }
    if (block.querySelector('[data-jjm-sponsored="0"][data-jjm-coupon]')) {
      continue;
    }

    block.dataset.jjmSponsored = '1';
  }

  // Most robust signal: a standalone visible "Sponsored" label anywhere in a
  // block, even when the block's leading text is an image caption. Promote the
  // inner [cel_widget_id] container to the enclosing card/widget so the whole
  // row disappears rather than leaving an empty shell.
  for (const label of root.querySelectorAll<HTMLElement>('span, a, div')) {
    if (label.childElementCount > 0 || isAriaHidden(label)) {
      continue;
    }
    if (!/^sponsored$/i.test((label.textContent ?? '').replace(/\s+/g, ' ').trim())) {
      continue;
    }

    let block = label.closest<HTMLElement>(
      '[cel_widget_id], .s-result-item, .s-widget, li.a-carousel-card',
    );

    if (block && !block.matches('.s-result-item, .s-widget, li.a-carousel-card')) {
      block = block.closest<HTMLElement>('.s-result-item, .s-widget') ?? block;
    }

    if (!block || block.matches('#search, .s-main-slot') || block.querySelector('.s-main-slot')) {
      continue;
    }

    block.dataset.jjmSponsored = '1';
  }
}

/**
 * Hides a carousel widget only when every product tile in it lacks a coupon.
 * Widgets without product tiles (for example "Narrow your search") and the
 * main results container are never touched.
 */
export function markCarouselWidgets(root: ParentNode = document): void {
  for (const widget of root.querySelectorAll<HTMLElement>('.s-widget')) {
    if (!widget.querySelector(CAROUSEL_SLOT_SELECTOR)) {
      continue;
    }
    if (widget.querySelector('.s-main-slot, #search')) {
      continue;
    }
    if (widget.classList.contains('AdHolder')) {
      widget.dataset.jjmSponsored = '1';
    }

    const slots = [...widget.querySelectorAll<HTMLElement>(CAROUSEL_SLOT_SELECTOR)];
    if (slots.length > 0 && slots.every((slot) => slot.dataset.jjmSponsored === '1')) {
      widget.dataset.jjmSponsored = '1';
    }

    if (!widget.querySelector('[data-jjm-coupon]')) {
      continue;
    }

    widget.toggleAttribute(EMPTY_WIDGET_ATTRIBUTE, !widget.querySelector('[data-jjm-coupon="1"]'));
  }
}

/**
 * Classifies every product tile under the supplied root and records the
 * result on the tile (and its carousel slot) for the CSS-only filter.
 */
export function scan(root: ParentNode = document): { total: number; coupons: number } {
  const cards = collectCards(root);
  let coupons = 0;

  for (const card of cards) {
    const has = hasCoupon(card);
    const sponsored = isSponsored(card);

    card.dataset.jjmCoupon = has ? '1' : '0';
    card.dataset.jjmSponsored = sponsored ? '1' : '0';

    const metrics = cardMetrics(card);
    card.dataset.jjmPrice = metrics.price === null ? '' : String(metrics.price);
    card.dataset.jjmEffective = metrics.effective === null ? '' : String(metrics.effective);
    card.dataset.jjmList = metrics.listPrice === null ? '' : String(metrics.listPrice);
    card.dataset.jjmRating = metrics.rating === null ? '' : String(metrics.rating);
    card.dataset.jjmRatings = metrics.ratings === null ? '' : String(metrics.ratings);
    card.dataset.jjmDiscount = metrics.discount === null ? '' : String(metrics.discount);
    card.dataset.jjmBrand = metrics.brand.slice(0, 300);
    card.dataset.jjmTitle = metrics.title.slice(0, 300);

    const slot = card.closest<HTMLElement>(CAROUSEL_SLOT_SELECTOR);
    if (slot) {
      slot.dataset.jjmCoupon = has ? '1' : '0';
      slot.dataset.jjmSponsored = sponsored ? '1' : '0';
    }

    if (has) {
      coupons += 1;
    }
  }

  markSponsoredBlocks(root);
  markCarouselWidgets(root);

  return { total: cards.length, coupons };
}

export function isProductPage(url: URL): boolean {
  const hostname = url.hostname.toLowerCase();
  const isAmazonHost = hostname === 'amazon.com' || hostname.endsWith('.amazon.com');
  return isAmazonHost && /^\/(?:dp|gp\/product)\//.test(url.pathname);
}

export function isSearchResultsPage(url: URL): boolean {
  const hostname = url.hostname.toLowerCase();
  const isAmazonHost = hostname === 'amazon.com' || hostname.endsWith('.amazon.com');
  // Search results live at /s, but Amazon also serves /s/ref=... variants for
  // navigation and pagination entry points.
  return isAmazonHost && /^\/s(?:\/|$)/.test(url.pathname);
}

/**
 * Catches Amazon's bot-check response even if it is served at a URL that looks
 * like a search page.
 */
export function isBotCheckPage(doc: Document = document): boolean {
  if (/\b(robot check|bot check|captcha)\b/i.test(doc.title)) {
    return true;
  }

  return (
    doc.querySelector(
      '#captchacharacters, form[action*="validateCaptcha" i], input[name*="captcha" i]',
    ) !== null
  );
}

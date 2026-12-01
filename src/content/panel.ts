import { COLUMN_CHOICES, type ColumnChoice } from './prefs';
import type { ProductHit } from './scan-pages';
import type { VariantOption } from './types';

export const PANEL_ID = 'jjm-results';

export interface PanelElements {
  root: HTMLElement;
  status: HTMLElement;
  summary: HTMLElement;
  summaryText: HTMLElement;
  summaryChips: HTMLElement;
  clearFilters: HTMLButtonElement;
  list: HTMLElement;
  clear: HTMLButtonElement;
  columns: HTMLSelectElement;
  variants: HTMLButtonElement;
  unhide: HTMLButtonElement;
  close: HTMLButtonElement;
}

export function getPanel(doc: Document = document): PanelElements | null {
  const root = doc.getElementById(PANEL_ID);
  if (!root) {
    return null;
  }

  const status = root.querySelector<HTMLElement>('.jjm-results-status');
  const summary = root.querySelector<HTMLElement>('.jjm-results-summary');
  const summaryText = root.querySelector<HTMLElement>('.jjm-results-summary-text');
  const summaryChips = root.querySelector<HTMLElement>('.jjm-results-chips');
  const clearFilters = root.querySelector<HTMLButtonElement>('.jjm-results-clear-filters');
  const list = root.querySelector<HTMLElement>('.jjm-hits');
  const clear = root.querySelector<HTMLButtonElement>('.jjm-results-clear');
  const columns = root.querySelector<HTMLSelectElement>('.jjm-results-columns');
  const variants = root.querySelector<HTMLButtonElement>('.jjm-results-variants');
  const unhide = root.querySelector<HTMLButtonElement>('.jjm-results-unhide');
  const close = root.querySelector<HTMLButtonElement>('.jjm-results-close');

  if (
    !status ||
    !summary ||
    !summaryText ||
    !summaryChips ||
    !clearFilters ||
    !list ||
    !clear ||
    !columns ||
    !variants ||
    !unhide ||
    !close
  ) {
    return null;
  }

  return {
    root,
    status,
    summary,
    summaryText,
    summaryChips,
    clearFilters,
    list,
    clear,
    columns,
    variants,
    unhide,
    close,
  };
}

export function createPanel(doc: Document = document): PanelElements {
  const root = doc.createElement('section');
  root.id = PANEL_ID;
  root.hidden = true;
  root.setAttribute('aria-label', 'Products from scanned pages');

  const head = doc.createElement('div');
  head.className = 'jjm-results-head';

  const title = doc.createElement('strong');
  title.className = 'jjm-results-title';
  title.textContent = 'Scan results';

  const status = doc.createElement('span');
  status.className = 'jjm-results-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const clear = doc.createElement('button');
  clear.className = 'jjm-results-clear';
  clear.type = 'button';
  clear.textContent = 'Clear history';

  const columnsField = doc.createElement('label');
  columnsField.className = 'jjm-results-columns-field';
  columnsField.append('Columns');

  const columns = doc.createElement('select');
  columns.className = 'jjm-results-columns';
  columns.title = 'Items per row in scan results';

  for (const value of COLUMN_CHOICES) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = value === 'auto' ? 'Auto' : value;
    columns.append(option);
  }
  columnsField.append(columns);

  const variants = doc.createElement('button');
  variants.className = 'jjm-results-variants';
  variants.type = 'button';
  variants.textContent = 'Load variants';

  const summary = doc.createElement('div');
  summary.className = 'jjm-results-summary';
  summary.setAttribute('role', 'status');
  summary.setAttribute('aria-live', 'polite');
  summary.hidden = true;

  const summaryText = doc.createElement('span');
  summaryText.className = 'jjm-results-summary-text';

  const summaryChips = doc.createElement('span');
  summaryChips.className = 'jjm-results-chips';

  const clearFilters = doc.createElement('button');
  clearFilters.className = 'jjm-results-clear-filters';
  clearFilters.type = 'button';
  clearFilters.textContent = 'Clear filters';

  summary.append(summaryText, summaryChips, clearFilters);

  const hide = doc.createElement('button');
  hide.className = 'jjm-results-unhide';
  hide.type = 'button';
  hide.textContent = 'Unhide all';

  const close = doc.createElement('button');
  close.className = 'jjm-results-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Close scan results');
  close.textContent = '×';

  head.append(title, status, clear, columnsField, variants, hide, close);

  const list = doc.createElement('div');
  list.className = 'jjm-hits';

  root.append(head, summary, list);

  return {
    root,
    status,
    summary,
    summaryText,
    summaryChips,
    clearFilters,
    list,
    clear,
    columns,
    variants,
    unhide: hide,
    close,
  };
}

export interface SummaryChip {
  label: string;
  onRemove: () => void;
}

export function setPanelSummary(
  panel: PanelElements,
  shown: number,
  total: number,
  chips: readonly SummaryChip[],
): void {
  if (total <= 0) {
    panel.summary.hidden = true;
    return;
  }

  const doc = panel.root.ownerDocument;
  panel.summary.hidden = false;

  const lead = doc.createTextNode('Showing ');
  const shownEl = doc.createElement('strong');
  shownEl.textContent = String(shown);
  const middle = doc.createTextNode(' of ');
  const totalEl = doc.createElement('strong');
  totalEl.textContent = String(total);
  const tail = doc.createTextNode(' scanned');
  panel.summaryText.replaceChildren(lead, shownEl, middle, totalEl, tail);

  panel.summaryChips.replaceChildren();
  for (const chip of chips) {
    const element = doc.createElement('span');
    element.className = 'jjm-results-chip';

    const label = doc.createElement('span');
    label.textContent = chip.label;

    const remove = doc.createElement('button');
    remove.type = 'button';
    remove.className = 'jjm-results-chip-remove';
    remove.setAttribute('aria-label', `Remove ${chip.label} filter`);
    remove.textContent = '×';
    remove.addEventListener('click', chip.onRemove);

    element.append(label, remove);
    panel.summaryChips.append(element);
  }

  panel.clearFilters.hidden = chips.length === 0;
}

export function setPanelColumns(panel: PanelElements, value: ColumnChoice): void {
  panel.columns.value = value;
  panel.list.style.gridTemplateColumns =
    value === 'auto' ? '' : `repeat(${value}, minmax(0, 1fr))`;
}

export function setPanelStatus(panel: PanelElements, message: string): void {
  if (panel.status.textContent !== message) {
    panel.status.textContent = message;
  }
}

export function setPanelOpen(panel: PanelElements, open: boolean): void {
  panel.root.hidden = !open;
}

export interface RenderOptions {
  /** Loads the hovered listing's own gallery images. */
  loadGallery?: (hit: ProductHit) => Promise<string[]>;
  /** Already-loaded gallery images, so re-renders don't lose thumbnails. */
  getCachedGallery?: (hit: ProductHit) => string[] | undefined;
  /** Permanently hides the clicked listing. */
  onHide?: (hit: ProductHit) => void;
  /** Opens the large product gallery for the clicked listing. */
  onOpenGallery?: (hit: ProductHit) => void;
  /** Clears every active filter so the scanned products can reappear. */
  onClearFilters?: () => void;
  /** Loads selectable variants and their prices for the listing. */
  loadVariants?: (hit: ProductHit) => Promise<VariantOption[]>;
}

export function renderHits(
  panel: PanelElements,
  hits: readonly ProductHit[],
  options: RenderOptions = {},
): void {
  panel.list.replaceChildren();

  if (hits.length === 0) {
    const doc = panel.root.ownerDocument;
    const empty = doc.createElement('div');
    empty.className = 'jjm-hits-empty';

    const copy = doc.createElement('p');
    copy.className = 'jjm-hits-empty-copy';
    copy.textContent = 'No products match the active filters.';

    empty.append(copy);

    if (options.onClearFilters) {
      const clear = doc.createElement('button');
      clear.type = 'button';
      clear.className = 'jjm-hits-empty-clear';
      clear.textContent = 'Clear filters';
      clear.addEventListener('click', options.onClearFilters);
      empty.append(clear);
    }

    panel.list.append(empty);
    return;
  }

  const doc = panel.root.ownerDocument;
  const fragment = doc.createDocumentFragment();

  const span = (className: string, text: string): HTMLSpanElement => {
    const element = doc.createElement('span');
    element.className = className;
    element.textContent = text;
    return element;
  };

  const fillThumbs = (target: HTMLElement, urls: readonly string[], title: string): void => {
    if (target.childElementCount > 0 || urls.length === 0) {
      return;
    }

    for (const url of urls.slice(0, 6)) {
      const thumb = span('jjm-hit-thumb', '');
      thumb.style.backgroundImage = `url(${JSON.stringify(url)})`;
      thumb.title = title;
      target.append(thumb);
    }
  };

  const findStrip = (asin: string): HTMLElement | null => {
    for (const card of panel.list.querySelectorAll<HTMLElement>('.jjm-hit')) {
      if (card.dataset.asin === asin) {
        return card.querySelector<HTMLElement>('.jjm-hit-thumbs');
      }
    }
    return null;
  };

  const fillVariants = (target: HTMLElement, variants: readonly VariantOption[]): void => {
    if (target.childElementCount > 0 || variants.length === 0) {
      return;
    }

    const prices = variants.map((variant) => variant.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    target.classList.toggle('jjm-hit-variants--spread', max > min * 1.15);
    target.append(
      span(
        'jjm-hit-variant-header',
        max > min * 1.05
          ? `Variants · $${min.toFixed(2)}–$${max.toFixed(2)}`
          : 'Variants',
      ),
    );

    for (const variant of variants.slice(0, 10)) {
      const chip = span('jjm-hit-variant', '');
      chip.append(
        span('jjm-hit-variant-label', variant.label),
        span('jjm-hit-variant-price', `$${variant.price.toFixed(2)}`),
      );
      target.append(chip);
    }

    if (variants.length > 10) {
      target.append(span('jjm-hit-variant-more', `+${variants.length - 10} more`));
    }
  };

  const findVariants = (asin: string): HTMLElement | null => {
    for (const card of panel.list.querySelectorAll<HTMLElement>('.jjm-hit')) {
      if (card.dataset.asin === asin) {
        return card.querySelector<HTMLElement>('.jjm-hit-variants');
      }
    }
    return null;
  };

  for (const hit of hits) {
    const link = doc.createElement('a');
    link.className = 'jjm-hit';
    link.dataset.asin = hit.asin;
    link.href = hit.url;
    link.target = '_blank';
    link.rel = 'noreferrer noopener';

    const canOpenGallery =
      options.onOpenGallery !== undefined && Boolean(hit.image || hit.videoUrl);

    if (canOpenGallery) {
      link.classList.add('jjm-hit--openable');
      link.addEventListener('click', (event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        options.onOpenGallery?.(hit);
      });
    }

    const media =
      hit.image || hit.videoUrl ? span('jjm-hit-media', '') : null;
    if (media) {
      link.append(media);
    }

    if (hit.image) {
      link.classList.add('jjm-hit--image');
      if (hit.site) {
        link.classList.add(`jjm-hit--${hit.site}`);
      }

      const bg = span('jjm-hit-bg', '');
      bg.setAttribute('aria-hidden', 'true');
      bg.style.backgroundImage = `url(${JSON.stringify(hit.image)})`;
      media?.append(bg);
    }

    if (hit.videoUrl) {
      const video = doc.createElement('video');
      video.className = 'jjm-hit-video';
      video.muted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.setAttribute('aria-hidden', 'true');
      video.setAttribute('tabindex', '-1');
      video.disablePictureInPicture = true;
      if (hit.image) {
        video.poster = hit.image;
      }

      const source = doc.createElement('source');
      source.src = hit.videoUrl;
      source.type = 'video/mp4';
      video.append(source);
      media?.append(video);
    }

    const body = span('jjm-hit-body', '');

    const title = span('jjm-hit-title', hit.title);
    title.title = hit.title;
    body.append(title);

    if (hit.seen !== undefined) {
      body.append(
        span(
          `jjm-hit-status ${hit.seen ? 'is-seen' : 'is-new'}`,
          hit.seen ? 'Seen before' : 'New',
        ),
      );
    }

    if (hit.rating) {
      const ratingRow = span('jjm-hit-rating', '');

      const score = Number.parseFloat(hit.rating);
      if (Number.isFinite(score)) {
        const stars = span('jjm-hit-stars', '');
        const filled = Math.max(0, Math.min(5, Math.round(score)));
        stars.textContent = '★'.repeat(filled) + '☆'.repeat(5 - filled);
        stars.setAttribute('aria-hidden', 'true');
        ratingRow.append(stars);
      }

      ratingRow.append(span('jjm-hit-score', hit.rating));

      if (hit.reviews) {
        ratingRow.append(span('jjm-hit-reviews', `(${hit.reviews})`));
      }

      body.append(ratingRow);
    }

    if (hit.bought) {
      body.append(span('jjm-hit-bought', hit.bought));
    }

    const priceRow = span('jjm-hit-price-row', '');
    priceRow.append(span('jjm-hit-price', hit.price || 'See price'));
    if (hit.listPrice) {
      priceRow.append(span('jjm-hit-list', hit.listPrice));
    }
    (media ?? body).append(priceRow);

    if (hit.coupon) {
      const coupon = span('jjm-hit-coupon', '');
      const priceMatch = hit.coupon.match(/\bcoupons?\s+price\b\s*(\$[\d.,]+)/i);
      if (priceMatch) {
        coupon.append(
          span('jjm-hit-coupon-label', 'Coupon price'),
          span('jjm-hit-coupon-price', priceMatch[1]),
        );
      } else {
        coupon.textContent = hit.coupon;
      }
      body.append(coupon);
    }

    if (hit.delivery) {
      body.append(span('jjm-hit-delivery', hit.delivery));
    }

    if (hit.weightLabel) {
      body.append(span('jjm-hit-weight', `Weight ${hit.weightLabel}`));
    }

    if (hit.site === 'etsy') {
      const variantsEl = span('jjm-hit-variants', '');
      if (hit.variants && hit.variants.length > 0) {
        fillVariants(variantsEl, hit.variants);
      }
      body.append(variantsEl);
    }

    if (hit.lowestSeen) {
      body.append(span('jjm-hit-lowest', `Lowest seen ${hit.lowestSeen}`));
    }

    if (hit.prime) {
      body.append(span('jjm-hit-prime', 'prime'));
    }

    body.append(span('jjm-hit-page', `p${hit.page}`));
    link.append(body);

    if (canOpenGallery && media) {
      const expand = span('jjm-hit-expand', '⤢');
      expand.setAttribute('aria-hidden', 'true');
      media.append(expand);
    }

    if ((hit.site === 'etsy' || hit.site === 'ebay') && hit.image) {
      const strip = span('jjm-hit-thumbs', '');
      strip.setAttribute('aria-hidden', 'true');
      media?.append(strip);

      const cached = options.getCachedGallery?.(hit);
      if (cached) {
        fillThumbs(strip, cached, hit.title);
      }

      const loadGallery = options.loadGallery;
      const loadVariants = options.loadVariants;

      if (loadGallery || loadVariants) {
        let requested = false;

        link.addEventListener(
          'mouseenter',
          () => {
            if (requested) {
              return;
            }
            requested = true;

            if (loadGallery) {
              void loadGallery(hit).then((urls) => {
                // The panel may have re-rendered mid-request; target the live card.
                fillThumbs(findStrip(hit.asin) ?? strip, urls, hit.title);
              });
            }

            if (loadVariants && hit.site === 'etsy') {
              void loadVariants(hit).then((variants) => {
                const target = findVariants(hit.asin);
                if (target) {
                  fillVariants(target, variants);
                }
              });
            }
          },
          { once: true },
        );
      }
    }

    const wrap = doc.createElement('div');
    wrap.className = 'jjm-hit-wrap';
    wrap.append(link);

    if (options.onHide) {
      const hide = span('jjm-hit-hide', 'Hide');
      hide.setAttribute('role', 'button');
      hide.setAttribute('tabindex', '0');
      hide.title = 'Hide this item permanently';
      hide.setAttribute('aria-label', `Hide ${hit.title}`);

      const trigger = (event: Event): void => {
        event.preventDefault();
        event.stopPropagation();
        options.onHide?.(hit);
      };

      hide.addEventListener('click', trigger);
      hide.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          trigger(event);
        }
      });

      wrap.append(hide);
    }

    fragment.append(wrap);
  }

  panel.list.append(fragment);
  observeVideos(panel.list);
}

const videoObservers = new WeakMap<HTMLElement, IntersectionObserver>();

function observeVideos(root: HTMLElement): void {
  videoObservers.get(root)?.disconnect();

  const videos = [...root.querySelectorAll<HTMLVideoElement>('video')];
  if (videos.length === 0) {
    return;
  }

  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
    for (const video of videos) {
      video.autoplay = false;
      video.pause();
    }
    return;
  }

  if (!('IntersectionObserver' in window)) {
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const video = entry.target as HTMLVideoElement;
        if (entry.isIntersecting) {
          void video.play().catch(() => undefined);
        } else {
          video.pause();
        }
      }
    },
    { threshold: 0.1 },
  );

  for (const video of videos) {
    observer.observe(video);
  }

  videoObservers.set(root, observer);
}

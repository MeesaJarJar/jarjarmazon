import { pickSite } from './sites';
import { parseVariants } from './sites/etsy';
import {
  ATTRIBUTE_FILTER_CLASS,
  BAR_ID,
  DARK_CLASS,
  DARK_ETSY_CLASS,
  FILTER_CLASS,
  HIDE_SPONSORED_CLASS,
  SALE_CLASS,
  type BarElements,
  createBar,
  ensureBarStyles,
  getBarElements,
  updateBarCount,
} from './bar';
import {
  discountPercent,
  effectivePrice,
  emptyFilters,
  hasActiveFilters,
  matchesFilters,
  parseCount,
  parsePrice,
  sortHits,
  type AttributeFilterState,
  type SortOption,
} from './filters';
import { HiddenItems } from './hidden';
import { openLightbox } from './lightbox';
import { ProductMemory } from './memory';
import {
  PANEL_ID,
  type PanelElements,
  createPanel,
  getPanel,
  renderHits,
  setPanelColumns,
  setPanelOpen,
  setPanelStatus,
  setPanelSummary,
  type SummaryChip,
} from './panel';
import {
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  type ColumnChoice,
  type Prefs,
} from './prefs';
import {
  fetchScanPages,
  PAGE_FETCH_DELAY_MS,
  type ProductHit,
} from './scan-pages';
import type { SiteAdapter, VariantOption } from './types';

const SCAN_DEBOUNCE_MS = 150;
const MAX_UI_PAGES = 10;
const DEFAULT_PAGES = 3;

function formatPrice(value: number): string {
  return `$${value.toFixed(2)}`;
}

function start(): void {
  const memory = new ProductMemory();
  const hidden = new HiddenItems();
  const currentUrl = new URL(window.location.href);
  const picked = pickSite(currentUrl);

  if (!picked) {
    return;
  }

  const site: SiteAdapter = picked;
  const initialPrefs = loadPrefs();

  // Etsy dark mode follows the visitor across the whole site, including
  // listing and account pages where the results bar is not mounted.
  if (site.id === 'etsy' && initialPrefs.darkMode) {
    ensureBarStyles(document);
    document.documentElement.classList.add(DARK_CLASS, DARK_ETSY_CLASS);
  }

  if (site.isProductPage(currentUrl) && !site.isBotCheck(document)) {
    site.recordProductVisit(memory);
    memory.flush();
    return;
  }

  if (!site.isSearchPage(currentUrl) || site.isBotCheck(document)) {
    return;
  }
  const seenAtStart = memory.snapshot();
  const recordedAsins = new Set<string>();
  const scannedAsins = new Set<string>();
  let lastHits: ProductHit[] = [];
  let lastRawHits: ProductHit[] = [];
  let lastPages = 0;
  let lastErrorCount = 0;
  let variantsBusy = false;
  let filterEnabled = initialPrefs.coupon;
  let saleOnly = initialPrefs.onSale;
  let showSponsored = initialPrefs.showSponsored;
  let hideSeen = initialPrefs.hideSeen;
  let darkMode = initialPrefs.darkMode;
  let sort: SortOption = initialPrefs.sort;
  let columns: ColumnChoice = initialPrefs.columns;
  let attrFilters: AttributeFilterState = emptyFilters();
  let attrTimer: number | undefined;
  let scanTimer: number | undefined;
  let observer: MutationObserver | null = null;
  let observedRoot: HTMLElement | null = null;
  let scanAbort: AbortController | null = null;
  const boundBars = new WeakSet<HTMLElement>();
  const boundPanels = new WeakSet<HTMLElement>();

  function getResultsRoot(): HTMLElement {
    return site.observeRoot();
  }

  function syncActiveInputs(bar: BarElements): void {
    const standard = [
      bar.priceMin,
      bar.priceMax,
      bar.weightMin,
      bar.weightMax,
      bar.brand,
      bar.hideSellers,
      bar.title,
      bar.exclude,
      bar.minRatings,
      bar.minStars,
      bar.minDiscount,
    ];

    for (const input of standard) {
      input.classList.toggle('jjm-input--active', input.value.trim() !== '');
    }

    bar.pages.classList.toggle(
      'jjm-input--active',
      bar.pages.value.trim() !== DEFAULT_PREFS.pages,
    );
    bar.sort.classList.toggle('jjm-input--active', bar.sort.value !== 'default');

    if (!scanAbort) {
      const pages = clampPages(bar.pages.value);
      bar.scan.textContent = `Scan ${pages} page${pages === 1 ? '' : 's'}`;
      bar.scan.setAttribute('aria-label', `Scan ${pages} page${pages === 1 ? '' : 's'}`);
    }
  }

  function applyState(bar: BarElements | null): void {
    document.documentElement.classList.toggle(FILTER_CLASS, filterEnabled);
    document.documentElement.classList.toggle(
      SALE_CLASS,
      site.id === 'amazon' && saleOnly,
    );
    document.documentElement.classList.toggle(HIDE_SPONSORED_CLASS, !showSponsored);
    document.documentElement.classList.toggle(DARK_CLASS, darkMode);
    document.documentElement.classList.toggle(
      DARK_ETSY_CLASS,
      darkMode && site.id === 'etsy',
    );
    if (bar) {
      bar.checkbox.checked = filterEnabled;
      bar.onSale.checked = saleOnly;
      bar.showSponsored.checked = showSponsored;
      bar.darkMode.checked = darkMode;
      bar.hideSeen.checked = hideSeen;
      bar.sort.value = sort;
      syncActiveInputs(bar);
    }
  }

  function applyPrefsToBar(bar: BarElements, prefs: Prefs): void {
    bar.priceMin.value = prefs.priceMin;
    bar.priceMax.value = prefs.priceMax;
    bar.weightMin.value = prefs.weightMin;
    bar.weightMax.value = prefs.weightMax;
    bar.brand.value = prefs.brand;
    bar.hideSellers.value = prefs.hideSellers;
    bar.title.value = prefs.titleIncludes;
    bar.exclude.value = prefs.exclude;
    bar.minRatings.value = prefs.minRatings;
    bar.minStars.value = prefs.minStars;
    bar.minDiscount.value = prefs.minDiscount;
    bar.onSale.checked = prefs.onSale;
    bar.hideSeen.checked = prefs.hideSeen;
    bar.darkMode.checked = prefs.darkMode;
    bar.sort.value = prefs.sort;
    bar.pages.value = prefs.pages;
  }

  function readPrefs(bar: BarElements): Prefs {
    return {
      coupon: bar.checkbox.checked,
      onSale: bar.onSale.checked,
      showSponsored: bar.showSponsored.checked,
      hideSeen: bar.hideSeen.checked,
      darkMode: bar.darkMode.checked,
      sort: bar.sort.value as SortOption,
      columns,
      priceMin: bar.priceMin.value,
      priceMax: bar.priceMax.value,
      weightMin: bar.weightMin.value,
      weightMax: bar.weightMax.value,
      brand: bar.brand.value,
      hideSellers: bar.hideSellers.value,
      titleIncludes: bar.title.value,
      exclude: bar.exclude.value,
      minRatings: bar.minRatings.value,
      minStars: bar.minStars.value,
      minDiscount: bar.minDiscount.value,
      pages: bar.pages.value,
    };
  }

  function commitBarFilters(bar: BarElements): void {
    filterEnabled = bar.checkbox.checked;
    showSponsored = bar.showSponsored.checked;
    hideSeen = bar.hideSeen.checked;
    sort = bar.sort.value as SortOption;
    attrFilters = readAttributeFilters(bar);
    applyState(bar);
    applyAttributeFilters();
    applySort();
    refreshPanel();
    savePrefs(readPrefs(bar));
  }

  function clearAllFilters(bar: BarElements): void {
    bar.checkbox.checked = false;
    bar.onSale.checked = false;
    bar.showSponsored.checked = true;
    bar.hideSeen.checked = false;
    bar.sort.value = 'default';

    for (const input of [
      bar.priceMin,
      bar.priceMax,
      bar.weightMin,
      bar.weightMax,
      bar.brand,
      bar.hideSellers,
      bar.title,
      bar.exclude,
      bar.minRatings,
      bar.minStars,
      bar.minDiscount,
    ]) {
      input.value = '';
    }

    commitBarFilters(bar);
  }

  function clearAllFiltersFromPanel(): void {
    const bar = getBarElements(document);
    if (bar) {
      clearAllFilters(bar);
    }
  }

  function activeFilterChips(bar: BarElements): SummaryChip[] {
    const chips: SummaryChip[] = [];
    const add = (label: string, clear: () => void): void => {
      chips.push({
        label,
        onRemove: () => {
          clear();
          commitBarFilters(bar);
        },
      });
    };

    if (bar.checkbox.checked) {
      add(site.id === 'amazon' ? 'Has coupon' : 'On sale', () => {
        bar.checkbox.checked = false;
      });
    }

    if (site.id === 'amazon' && bar.onSale.checked) {
      add('On sale', () => {
        bar.onSale.checked = false;
      });
    }

    if (!bar.showSponsored.checked) {
      add('Sponsored hidden', () => {
        bar.showSponsored.checked = true;
      });
    }

    const priceMin = bar.priceMin.value.trim();
    const priceMax = bar.priceMax.value.trim();
    if (priceMin || priceMax) {
      add(
        priceMin && priceMax
          ? `Price $${priceMin}–$${priceMax}`
          : priceMin
            ? `Price ≥ $${priceMin}`
            : `Price ≤ $${priceMax}`,
        () => {
          bar.priceMin.value = '';
          bar.priceMax.value = '';
        },
      );
    }

    const weightMin = bar.weightMin.value.trim();
    const weightMax = bar.weightMax.value.trim();
    if (weightMin || weightMax) {
      add(
        weightMin && weightMax
          ? `Weight ${weightMin}–${weightMax} kg`
          : weightMin
            ? `Weight ≥ ${weightMin} kg`
            : `Weight ≤ ${weightMax} kg`,
        () => {
          bar.weightMin.value = '';
          bar.weightMax.value = '';
        },
      );
    }

    if (bar.brand.value.trim()) {
      add(`Brand: ${bar.brand.value.trim()}`, () => {
        bar.brand.value = '';
      });
    }

    if (bar.hideSellers.value.trim()) {
      add(`Sellers hidden: ${bar.hideSellers.value.trim()}`, () => {
        bar.hideSellers.value = '';
      });
    }

    if (bar.title.value.trim()) {
      add(`Title: ${bar.title.value.trim()}`, () => {
        bar.title.value = '';
      });
    }

    if (bar.exclude.value.trim()) {
      add(`Excluding: ${bar.exclude.value.trim()}`, () => {
        bar.exclude.value = '';
      });
    }

    if (bar.minRatings.value.trim()) {
      add(`Min ${bar.minRatings.value.trim()} reviews`, () => {
        bar.minRatings.value = '';
      });
    }

    if (bar.minStars.value.trim()) {
      add(`Min ${bar.minStars.value.trim()}★`, () => {
        bar.minStars.value = '';
      });
    }

    if (bar.minDiscount.value.trim()) {
      add(`Min ${bar.minDiscount.value.trim()}% off`, () => {
        bar.minDiscount.value = '';
      });
    }

    if (bar.hideSeen.checked) {
      const seen = lastRawHits.filter(
        (hit) => seenAtStart.has(hit.asin) || scannedAsins.has(hit.asin),
      ).length;
      add(`Seen hidden (${seen})`, () => {
        bar.hideSeen.checked = false;
      });
    }

    return chips;
  }

  function updatePanelSummary(panel: PanelElements, shown: number, total: number): void {
    const bar = getBarElements(document);
    if (!bar) {
      return;
    }
    setPanelSummary(panel, shown, total, activeFilterChips(bar));
  }

  function readAttributeFilters(bar: BarElements): AttributeFilterState {
    const num = (input: HTMLInputElement): number | null => {
      const value = Number.parseFloat(input.value);
      return Number.isFinite(value) ? value : null;
    };

    const stars = num(bar.minStars);

    return {
      priceMin: num(bar.priceMin),
      priceMax: num(bar.priceMax),
      weightMin: num(bar.weightMin),
      weightMax: num(bar.weightMax),
      brand: bar.brand.value.trim(),
      hideSellers: bar.hideSellers.value.trim(),
      titleIncludes: bar.title.value.trim(),
      exclude: bar.exclude.value.trim(),
      minRatings: num(bar.minRatings),
      minStars: stars === null ? null : Math.min(5, Math.max(0, stars)),
      minDiscount: num(bar.minDiscount),
    };
  }

  function numberOrNull(value: string | undefined): number | null {
    if (!value) {
      return null;
    }
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function applyAttributeFilters(): void {
    const active = hasActiveFilters(attrFilters);
    document.documentElement.classList.toggle(ATTRIBUTE_FILTER_CLASS, active || hideSeen);

    for (const card of site.collectCards(document)) {
      const asin = site.cardId(card);
      const seen = seenAtStart.has(asin);
      const isHidden = hidden.has(asin);
      const price = numberOrNull(card.dataset.jjmPrice);
      const list = numberOrNull(card.dataset.jjmList);
      const onSale = price !== null && list !== null && list > price;
      card.dataset.jjmSeen = seen ? '1' : '0';
      card.dataset.jjmHidden = isHidden ? '1' : '0';
      card.dataset.jjmSale = onSale ? '1' : '0';

      const hiddenByAttrs =
        active &&
        !matchesFilters(
          {
            price: numberOrNull(card.dataset.jjmPrice),
            effective: numberOrNull(card.dataset.jjmEffective),
            listPrice: numberOrNull(card.dataset.jjmList),
            rating: numberOrNull(card.dataset.jjmRating),
            ratings: numberOrNull(card.dataset.jjmRatings),
            discount: numberOrNull(card.dataset.jjmDiscount),
            weightMin: numberOrNull(card.dataset.jjmWeightMin),
            weightMax: numberOrNull(card.dataset.jjmWeightMax),
            seller: card.dataset.jjmSeller ?? '',
            brand: card.dataset.jjmBrand ?? '',
            title: card.dataset.jjmTitle ?? '',
          },
          attrFilters,
        );

      const hide = isHidden || hiddenByAttrs || (hideSeen && seen);
      card.dataset.jjmHide = hide ? '1' : '0';

      const slot = site.slotOf(card);
      if (slot) {
        slot.dataset.jjmHide = hide ? '1' : '0';
        slot.dataset.jjmSale = onSale ? '1' : '0';
      }
    }
  }

  /**
   * Uses CSS `order` rather than moving DOM nodes, so Amazon's React handlers
   * stay attached. Only applies when the results grid is a flat list of cards;
   * mixed widget sections are left untouched.
   */
  function applySort(): void {
    const units = site.sortUnits();
    if (!units) {
      return;
    }

    if (sort === 'default' || units.length === 0) {
      for (const unit of units) {
        unit.style.order = '';
      }
      return;
    }

    const value = (card: HTMLElement): number | null => {
      if (sort === 'rating') {
        return numberOrNull(card.dataset.jjmRating);
      }
      if (sort === 'discount') {
        const list = numberOrNull(card.dataset.jjmList);
        const price =
          numberOrNull(card.dataset.jjmEffective) ?? numberOrNull(card.dataset.jjmPrice);
        if (list === null || price === null || list <= 0 || price >= list) {
          return null;
        }
        return (list - price) / list;
      }
      return numberOrNull(card.dataset.jjmEffective) ?? numberOrNull(card.dataset.jjmPrice);
    };

    const direction = sort === 'price-asc' ? 1 : -1;
    const sorted = [...units].sort((a, b) => {
      const left = value(a);
      const right = value(b);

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

    sorted.forEach((card, index) => {
      card.style.order = String(index + 1);
    });
  }

  function recordCard(card: HTMLElement): void {
    const asin = site.cardId(card);
    if (!asin || recordedAsins.has(asin) || hidden.has(asin)) {
      return;
    }
    recordedAsins.add(asin);

    memory.record({
      asin,
      title: (card.dataset.jjmTitle ?? '').trim() || asin,
      price: numberOrNull(card.dataset.jjmPrice),
      effective:
        numberOrNull(card.dataset.jjmEffective) ?? numberOrNull(card.dataset.jjmPrice),
    });
  }

  function recordHit(hit: ProductHit): void {
    memory.record({
      asin: hit.asin,
      title: hit.title,
      price: hit.priceValue ?? parsePrice(hit.price),
      effective:
        hit.effectiveValue !== undefined
          ? hit.effectiveValue
          : effectivePrice(hit.price, hit.coupon),
    });
  }

  function hideItem(hit: ProductHit): void {
    hidden.add(hit.asin);
    refreshPanel();
    applyAttributeFilters();
  }

  function unhideItems(): void {
    hidden.clear();
    refreshPanel();
    applyAttributeFilters();
  }

  function clearSeenMemory(): void {
    memory.clear();
    seenAtStart.clear();
    recordedAsins.clear();
    scannedAsins.clear();
    lastHits = decorateHits(lastHits);

    const panel = getPanel(document);
    if (panel) {
      renderHits(panel, lastHits, {
        loadGallery,
        getCachedGallery: (hit) => listingResults.get(galleryCacheKey(hit))?.gallery,
        onHide: hideItem,
        onOpenGallery: openProductGallery,
        onClearFilters: clearAllFiltersFromPanel,
        loadVariants,
      });
    }

    applyAttributeFilters();
  }

  interface ListingDetails {
    gallery: string[];
    variants: VariantOption[];
  }

  const listingCache = new Map<string, Promise<ListingDetails>>();
  const listingResults = new Map<string, ListingDetails>();

  function galleryKey(url: string): string {
    try {
      const parsed = new URL(url);
      return `${parsed.origin}${parsed.pathname
        .replace(/\/il_[^/]+$/, '')
        .replace(/\/s-l[^/]+$/, '')}`;
    } catch {
      return url;
    }
  }

  function galleryCacheKey(hit: ProductHit): string {
    return `${hit.site ?? 'etsy'}:${hit.asin}`;
  }

  function ebayGalleryImage(img: HTMLImageElement): string {
    const raw =
      img.getAttribute('data-defer-load') ||
      img.getAttribute('data-src') ||
      img.getAttribute('src') ||
      '';
    try {
      const url = new URL(raw, 'https://www.ebay.com');
      if (url.protocol !== 'https:' || !/(^|\.)ebayimg\.com$/i.test(url.hostname)) {
        return '';
      }
      url.pathname = url.pathname.replace(/\/s-l\d+\.(jpg|jpeg|webp|png)$/i, '/s-l500.$1');
      return url.toString();
    } catch {
      return '';
    }
  }

  /** Fetches a listing page once; supplies both gallery images and variants. */
  function loadListingDetails(hit: ProductHit): Promise<ListingDetails> {
    const cacheKey = galleryCacheKey(hit);
    const cached = listingCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const request = (async (): Promise<ListingDetails> => {
      try {
        const base =
          hit.site === 'ebay'
            ? `https://www.ebay.com/itm/${hit.asin}/`
            : `https://www.etsy.com/listing/${hit.asin}/`;
        const response = await fetch(base, {
          credentials: 'include',
          headers: { accept: 'text/html' },
        });
        if (!response.ok) {
          return { gallery: [], variants: [] };
        }

        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        const primary = hit.image ? galleryKey(hit.image) : '';
        const seen = new Set<string>();
        const gallery: string[] = [];

        if (hit.site === 'ebay') {
          const images = doc.querySelectorAll<HTMLImageElement>(
            '[data-testid="x-photos"] img, .ux-image-carousel img, .ux-image-grid img',
          );

          for (const img of images) {
            const src = ebayGalleryImage(img);
            if (!src) {
              continue;
            }
            const key = galleryKey(src);
            if (key === primary || seen.has(key)) {
              continue;
            }
            seen.add(key);
            gallery.push(src);
            if (gallery.length >= 12) {
              break;
            }
          }

          return { gallery, variants: [] };
        }

        const shop = hit.shopId ? `/${hit.shopId}/r/il/` : '/r/il/';

        for (const img of doc.querySelectorAll<HTMLImageElement>('img')) {
          const src = img.getAttribute('src') ?? '';
          if (!/^https:\/\/i\.etsystatic\.com\//.test(src) || !src.includes(shop)) {
            continue;
          }
          const key = galleryKey(src);
          if (key === primary || seen.has(key)) {
            continue;
          }
          seen.add(key);
          gallery.push(src);
          if (gallery.length >= 12) {
            break;
          }
        }

        return { gallery, variants: parseVariants(doc) };
      } catch {
        return { gallery: [], variants: [] };
      }
    })().then((details) => {
      listingResults.set(cacheKey, details);
      return details;
    });

    listingCache.set(cacheKey, request);
    return request;
  }

  function loadGallery(hit: ProductHit): Promise<string[]> {
    return loadListingDetails(hit).then((details) => details.gallery);
  }

  function loadVariants(hit: ProductHit): Promise<VariantOption[]> {
    return loadListingDetails(hit).then((details) => {
      const key = galleryCacheKey(hit);

      for (const target of [lastRawHits, lastHits]) {
        for (const candidate of target) {
          if (galleryCacheKey(candidate) === key) {
            candidate.variants = details.variants;
          }
        }
      }

      return details.variants;
    });
  }

  function openProductGallery(hit: ProductHit): void {
    if (!hit.image && !hit.videoUrl) {
      return;
    }

    const key = galleryCacheKey(hit);
    const cached = listingResults.get(key)?.gallery;
    const canFetchGallery = hit.site === 'etsy' || hit.site === 'ebay';
    const images = [hit.image, ...(cached ?? [])].filter(
      (url): url is string => typeof url === 'string' && url.length > 0,
    );

    openLightbox({
      title: hit.title,
      price: hit.price,
      listPrice: hit.listPrice,
      url: hit.url,
      images,
      videoUrl: hit.videoUrl,
      moreImages:
        canFetchGallery && cached === undefined ? loadGallery(hit) : undefined,
    });
  }

  async function loadAllVariants(): Promise<void> {
    if (variantsBusy || site.id !== 'etsy') {
      return;
    }

    const panel = getPanel(document);
    if (!panel) {
      return;
    }

    variantsBusy = true;
    panel.variants.disabled = true;
    const label = panel.variants.textContent;
    const targets = lastHits.filter(
      (hit) => (hit.site ?? 'etsy') === 'etsy' && !hit.variants?.length,
    );

    try {
      let done = 0;

      for (const hit of targets) {
        if (!panel.root.isConnected) {
          break;
        }
        panel.variants.textContent = `Loading ${done + 1}/${targets.length}`;
        await loadVariants(hit);
        done += 1;
        await new Promise((resolve) => setTimeout(resolve, 300));
      }

      if (panel.root.isConnected) {
        renderHits(panel, lastHits, {
          loadGallery,
          getCachedGallery: (hit) => listingResults.get(galleryCacheKey(hit))?.gallery,
          onHide: hideItem,
          onOpenGallery: openProductGallery,
          onClearFilters: clearAllFiltersFromPanel,
          loadVariants,
        });
        setPanelStatus(
          panel,
          targets.length === 0
            ? 'Variants already loaded'
            : `Loaded variants for ${done} listing${done === 1 ? '' : 's'}`,
        );
      }
    } finally {
      panel.variants.textContent = label || 'Load variants';
      panel.variants.disabled = false;
      variantsBusy = false;
    }
  }

  function decorateHits(hits: ProductHit[]): ProductHit[] {
    return hits.map((hit) => {
      const seen = seenAtStart.has(hit.asin);
      const record = memory.get(hit.asin);

      return {
        ...hit,
        seen,
        lowestSeen:
          seen && record?.lowest !== null && record?.lowest !== undefined
            ? formatPrice(record.lowest)
            : undefined,
      };
    });
  }

  function buildHitPredicate(bar: BarElements): (hit: ProductHit) => boolean {
    const filterState = readAttributeFilters(bar);
    const requireCoupon = bar.checkbox.checked;
    const requireSale = site.id === 'amazon' && bar.onSale.checked;
    const includeSponsored = bar.showSponsored.checked;
    const hideSeenNow = bar.hideSeen.checked;

    return (hit) => {
      if (hidden.has(hit.asin)) {
        return false;
      }
      if (requireCoupon && !hit.hasCoupon) {
        return false;
      }
      if (requireSale) {
        const price = hit.priceValue ?? parsePrice(hit.price);
        const list = parsePrice(hit.listPrice);
        if (price === null || list === null || list <= price) {
          return false;
        }
      }
      if (!includeSponsored && hit.sponsored) {
        return false;
      }
      if (hideSeenNow && (seenAtStart.has(hit.asin) || scannedAsins.has(hit.asin))) {
        return false;
      }

      return matchesFilters(
        {
          price: hit.priceValue ?? parsePrice(hit.price),
          effective:
            hit.effectiveValue !== undefined
              ? hit.effectiveValue
              : effectivePrice(hit.price, hit.coupon),
          listPrice: parsePrice(hit.listPrice),
          rating: hit.rating ? Number.parseFloat(hit.rating) : null,
          ratings: parseCount(hit.reviews),
          discount:
            hit.discountValue !== undefined
              ? hit.discountValue
              : discountPercent(hit.price, hit.listPrice, hit.coupon),
          weightMin: hit.weightMinKg ?? null,
          weightMax: hit.weightMaxKg ?? null,
          seller: hit.seller ?? hit.title,
          brand: hit.title,
          title: hit.title,
        },
        filterState,
      );
    };
  }

  function dealWords(
    count: number,
    requireCoupon: boolean,
    requireSale = false,
  ): string {
    if (requireSale && !requireCoupon) {
      return count === 1 ? 'sale product' : 'sale products';
    }
    if (requireCoupon) {
      if (site.id !== 'amazon') {
        return count === 1 ? 'discounted product' : 'discounted products';
      }
      return count === 1 ? 'coupon product' : 'coupon products';
    }
    return count === 1 ? 'product' : 'products';
  }

  function scanStatusText(count: number, pages: number, errors: number): string {
    const pageWord = pages === 1 ? 'page' : 'pages';
    const errorNote = errors ? ` · ${errors} page error${errors === 1 ? '' : 's'}` : '';
    const bar = getBarElements(document);
    const requireCoupon = bar?.checkbox.checked ?? false;
    const requireSale = site.id === 'amazon' && (bar?.onSale.checked ?? false);

    return `${pages} ${pageWord} · ${count} ${dealWords(count, requireCoupon, requireSale)}${errorNote}`;
  }

  /**
   * Re-applies the current filters to the raw scan results, so changing a
   * filter after scanning updates the panel without another scan.
   */
  function refreshPanel(): void {
    if (lastRawHits.length === 0) {
      return;
    }

    const bar = getBarElements(document);
    const panel = getPanel(document);
    if (!bar || !panel) {
      return;
    }

    const filtered = lastRawHits.filter(buildHitPredicate(bar));
    for (const hit of filtered) {
      recordHit(hit);
    }

    lastHits = decorateHits(sortHits(filtered, sort));
    renderHits(panel, lastHits, {
      loadGallery,
      getCachedGallery: (hit) => listingResults.get(galleryCacheKey(hit))?.gallery,
      onHide: hideItem,
      onOpenGallery: openProductGallery,
      onClearFilters: clearAllFiltersFromPanel,
      loadVariants,
    });
    setPanelStatus(panel, scanStatusText(filtered.length, lastPages, lastErrorCount));
    updatePanelSummary(panel, filtered.length, lastRawHits.length);
  }

  function queueAttributeFilters(bar: BarElements): void {
    if (attrTimer !== undefined) {
      window.clearTimeout(attrTimer);
    }

    attrTimer = window.setTimeout(() => {
      attrTimer = undefined;
      attrFilters = readAttributeFilters(bar);
      applyAttributeFilters();
      refreshPanel();
      savePrefs(readPrefs(bar));
    }, 120);
  }

  function clampPages(raw: string): number {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      return DEFAULT_PAGES;
    }
    return Math.min(Math.max(1, parsed), MAX_UI_PAGES);
  }

  function bindPanel(panel: PanelElements, bar: BarElements): void {
    if (boundPanels.has(panel.root)) {
      return;
    }
    boundPanels.add(panel.root);

    panel.columns.addEventListener('change', () => {
      columns = panel.columns.value as ColumnChoice;
      setPanelColumns(panel, columns);
      savePrefs(readPrefs(bar));
    });

    panel.clearFilters.addEventListener('click', () => {
      clearAllFilters(bar);
    });

    panel.close.addEventListener('click', () => {
      scanAbort?.abort();
      setPanelOpen(panel, false);
    });

    panel.clear.addEventListener('click', () => {
      clearSeenMemory();
      setPanelStatus(panel, 'History cleared');
    });

    panel.unhide.addEventListener('click', () => {
      unhideItems();
    });

    if (site.id !== 'etsy') {
      panel.variants.disabled = true;
      panel.variants.title = 'Variant loading is available on Etsy for now';
    }

    panel.variants.addEventListener('click', () => {
      void loadAllVariants();
    });
  }

  function ensurePanel(root: HTMLElement, bar: BarElements): PanelElements {
    let panel = getPanel(document);

    if (!panel) {
      panel = createPanel(document);
    }

    if (bar.root.nextElementSibling !== panel.root) {
      root.insertBefore(panel.root, bar.root.nextSibling);
    }

    bindPanel(panel, bar);
    setPanelColumns(panel, columns);
    return panel;
  }

  function bindBar(bar: BarElements): void {
    if (boundBars.has(bar.root)) {
      return;
    }
    boundBars.add(bar.root);

    bar.checkbox.addEventListener('change', () => {
      filterEnabled = bar.checkbox.checked;
      applyState(bar);
      refreshPanel();
      savePrefs(readPrefs(bar));
    });

    bar.onSale.addEventListener('change', () => {
      saleOnly = bar.onSale.checked;
      applyState(bar);
      refreshPanel();
      savePrefs(readPrefs(bar));
    });

    bar.showSponsored.addEventListener('change', () => {
      showSponsored = bar.showSponsored.checked;
      applyState(bar);
      refreshPanel();
      savePrefs(readPrefs(bar));
    });

    bar.darkMode.addEventListener('change', () => {
      darkMode = bar.darkMode.checked;
      applyState(bar);
      savePrefs(readPrefs(bar));
    });

    bar.scan.addEventListener('click', () => {
      void runScan();
    });

    for (const input of [
      bar.priceMin,
      bar.priceMax,
      bar.weightMin,
      bar.weightMax,
      bar.brand,
      bar.hideSellers,
      bar.exclude,
      bar.minRatings,
      bar.minStars,
      bar.minDiscount,
      bar.title,
    ]) {
      input.addEventListener('input', () => {
        syncActiveInputs(bar);
        queueAttributeFilters(bar);
      });
      input.addEventListener('change', () => {
        syncActiveInputs(bar);
        queueAttributeFilters(bar);
      });
    }

    bar.pages.addEventListener('change', () => {
      syncActiveInputs(bar);
      savePrefs(readPrefs(bar));
    });

    bar.hideSeen.addEventListener('change', () => {
      hideSeen = bar.hideSeen.checked;
      applyAttributeFilters();
      refreshPanel();
      savePrefs(readPrefs(bar));
    });

    bar.clearSeen.addEventListener('click', () => {
      clearSeenMemory();
      bar.clearSeen.textContent = 'Cleared';
      window.setTimeout(() => {
        bar.clearSeen.textContent = 'Clear seen';
      }, 1200);
    });

    bar.sort.addEventListener('change', () => {
      sort = bar.sort.value as SortOption;
      syncActiveInputs(bar);
      applySort();
      refreshPanel();
      savePrefs(readPrefs(bar));
    });

    bar.reset.addEventListener('click', () => {
      filterEnabled = false;
      saleOnly = false;
      showSponsored = false;
      hideSeen = false;
      sort = 'default';

      for (const input of [
        bar.priceMin,
        bar.priceMax,
        bar.weightMin,
        bar.weightMax,
        bar.brand,
        bar.hideSellers,
        bar.title,
        bar.exclude,
        bar.minRatings,
        bar.minStars,
        bar.minDiscount,
      ]) {
        input.value = '';
      }

      bar.pages.value = DEFAULT_PREFS.pages;
      bar.sort.value = 'default';
      attrFilters = emptyFilters();
      applyState(bar);
      applyAttributeFilters();
      applySort();
      savePrefs(readPrefs(bar));
      bar.checkbox.focus({ preventScroll: true });
    });
  }

  function ensureBar(root: HTMLElement): BarElements {
    let bar = getBarElements(document);

    if (!bar) {
      bar = createBar(document, {
        couponLabel: site.id === 'amazon' ? 'Has coupon' : 'On sale',
        showSaleFilter: site.id === 'amazon',
        supportsRatings: site.supportsRatings,
        supportsWeight: site.supportsWeight === true,
        supportsSellers: site.supportsSellers === true,
      });
      applyPrefsToBar(bar, loadPrefs());
      bindBar(bar);
      root.prepend(bar.root);
    } else {
      bindBar(bar);
      if (root.firstElementChild !== bar.root) {
        root.prepend(bar.root);
      }
    }

    applyState(bar);
    return bar;
  }

  async function runScan(): Promise<void> {
    if (scanAbort) {
      scanAbort.abort();
      return;
    }

    const root = getResultsRoot();
    const bar = ensureBar(root);
    const panel = ensurePanel(root, bar);
    const pages = clampPages(bar.pages.value);

    bar.pages.value = String(pages);
    syncActiveInputs(bar);
    savePrefs(readPrefs(bar));
    setPanelOpen(panel, true);
    renderHits(panel, [], {
      loadGallery,
      getCachedGallery: (hit) => listingResults.get(galleryCacheKey(hit))?.gallery,
      onHide: hideItem,
      onOpenGallery: openProductGallery,
      onClearFilters: clearAllFiltersFromPanel,
      loadVariants,
    });
    setPanelStatus(panel, `Scanning 0/${pages}…`);
    panel.summary.hidden = true;

    attrFilters = readAttributeFilters(bar);
    applyAttributeFilters();

    const includeHit = buildHitPredicate(bar);

    scanAbort = new AbortController();
    bar.scan.textContent = 'Stop';
    bar.scan.setAttribute('aria-label', 'Stop scanning pages');
    bar.scan.setAttribute('aria-busy', 'true');

    try {
      const result = await fetchScanPages({
        site,
        currentUrl: window.location.href,
        pages,
        doc: document,
        includeHit,
        delayMs: PAGE_FETCH_DELAY_MS,
        signal: scanAbort.signal,
        onProgress: ({ done, total, hits }) => {
          setPanelStatus(
            panel,
            `Scanning ${done}/${total} · ${hits} product${hits === 1 ? '' : 's'} found`,
          );
        },
      });

      lastRawHits = result.all;
      lastPages = pages;
      lastErrorCount = result.errors.length;

      for (const hit of result.hits) {
        recordHit(hit);
        scannedAsins.add(hit.asin);
      }

      lastHits = decorateHits(sortHits(result.hits, sort));
      renderHits(panel, lastHits, {
        loadGallery,
        getCachedGallery: (hit) => listingResults.get(galleryCacheKey(hit))?.gallery,
        onHide: hideItem,
        onOpenGallery: openProductGallery,
        onClearFilters: clearAllFiltersFromPanel,
        loadVariants,
      });
      setPanelStatus(panel, scanStatusText(result.hits.length, pages, result.errors.length));
      updatePanelSummary(panel, result.hits.length, result.all.length);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setPanelStatus(panel, 'Scan stopped');
      } else {
        setPanelStatus(
          panel,
          `Scan failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    } finally {
      scanAbort = null;
      bar.scan.setAttribute('aria-busy', 'false');
      syncActiveInputs(bar);
    }
  }

  function stop(): void {
    scanAbort?.abort();
    scanAbort = null;
    observer?.disconnect();
    observer = null;
    observedRoot = null;

    if (scanTimer !== undefined) {
      window.clearTimeout(scanTimer);
      scanTimer = undefined;
    }

    if (attrTimer !== undefined) {
      window.clearTimeout(attrTimer);
      attrTimer = undefined;
    }

    document.getElementById(BAR_ID)?.remove();
    document.getElementById(PANEL_ID)?.remove();
    document.documentElement.classList.remove(
      FILTER_CLASS,
      HIDE_SPONSORED_CLASS,
      ATTRIBUTE_FILTER_CLASS,
    );
    filterEnabled = false;
    showSponsored = false;
    hideSeen = false;
    sort = 'default';
    attrFilters = emptyFilters();
  }

  function observe(root: HTMLElement): void {
    if (observer && observedRoot === root) {
      return;
    }

    observer?.disconnect();
    observedRoot = root;
    observer = new MutationObserver(() => scheduleScan());
    observer.observe(root, { childList: true, subtree: true });
  }

  function rescan(): void {
    if (!site.isSearchPage(new URL(window.location.href)) || site.isBotCheck(document)) {
      stop();
      return;
    }

    const root = getResultsRoot();
    const stats = site.scan(root);
    const bar = ensureBar(root);
    ensurePanel(root, bar);

    for (const card of site.collectCards(document)) {
      recordCard(card);
    }

    updateBarCount(
      bar,
      stats.total,
      stats.coupons,
      site.id !== 'amazon' ? 'discounts' : 'coupons',
    );
    attrFilters = readAttributeFilters(bar);
    applyAttributeFilters();
    applySort();
    observe(root);
  }

  function scheduleScan(): void {
    if (scanTimer !== undefined) {
      window.clearTimeout(scanTimer);
    }

    scanTimer = window.setTimeout(() => {
      scanTimer = undefined;
      rescan();
    }, SCAN_DEBOUNCE_MS);
  }

  window.addEventListener('pagehide', () => scanAbort?.abort());
  rescan();
}

start();

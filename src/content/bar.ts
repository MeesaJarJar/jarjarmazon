import barCss from './bar.css?inline';

export const BAR_ID = 'jjm-bar';
export const FILTER_CLASS = 'jjm-coupon-only';
export const SALE_CLASS = 'jjm-sale-only';
export const HIDE_SPONSORED_CLASS = 'jjm-hide-sponsored';
export const ATTRIBUTE_FILTER_CLASS = 'jjm-attr-filter';
export const DARK_CLASS = 'jjm-dark';
export const DARK_ETSY_CLASS = 'jjm-dark-etsy';
const STYLE_ID = 'jjm-styles';

export interface BarElements {
  root: HTMLElement;
  checkbox: HTMLInputElement;
  onSale: HTMLInputElement;
  showSponsored: HTMLInputElement;
  darkMode: HTMLInputElement;
  count: HTMLElement;
  priceMin: HTMLInputElement;
  priceMax: HTMLInputElement;
  weightMin: HTMLInputElement;
  weightMax: HTMLInputElement;
  brand: HTMLInputElement;
  hideSellers: HTMLInputElement;
  title: HTMLInputElement;
  exclude: HTMLInputElement;
  minRatings: HTMLInputElement;
  minStars: HTMLInputElement;
  minDiscount: HTMLInputElement;
  hideSeen: HTMLInputElement;
  clearSeen: HTMLButtonElement;
  sort: HTMLSelectElement;
  pages: HTMLInputElement;
  scan: HTMLButtonElement;
  reset: HTMLButtonElement;
}

export function ensureBarStyles(doc: Document = document): void {
  if (doc.getElementById(STYLE_ID)) {
    return;
  }

  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = barCss;
  (doc.head ?? doc.documentElement).append(style);
}

export function getBarElements(doc: Document = document): BarElements | null {
  const root = doc.getElementById(BAR_ID);
  if (!root) {
    return null;
  }

  const query = <T extends HTMLElement>(id: string): T | null =>
    root.querySelector<T>(`#${id}`);

  const checkbox = query<HTMLInputElement>('jjm-has-coupon');
  const onSale = query<HTMLInputElement>('jjm-on-sale');
  const showSponsored = query<HTMLInputElement>('jjm-show-sponsored');
  const darkMode = query<HTMLInputElement>('jjm-dark');
  const count = query<HTMLElement>('jjm-count');
  const priceMin = query<HTMLInputElement>('jjm-price-min');
  const priceMax = query<HTMLInputElement>('jjm-price-max');
  const weightMin = query<HTMLInputElement>('jjm-weight-min');
  const weightMax = query<HTMLInputElement>('jjm-weight-max');
  const brand = query<HTMLInputElement>('jjm-brand');
  const hideSellers = query<HTMLInputElement>('jjm-hide-sellers');
  const title = query<HTMLInputElement>('jjm-title');
  const exclude = query<HTMLInputElement>('jjm-exclude');
  const minRatings = query<HTMLInputElement>('jjm-min-ratings');
  const minStars = query<HTMLInputElement>('jjm-min-stars');
  const minDiscount = query<HTMLInputElement>('jjm-min-discount');
  const hideSeen = query<HTMLInputElement>('jjm-hide-seen');
  const clearSeen = query<HTMLButtonElement>('jjm-clear-seen');
  const sort = query<HTMLSelectElement>('jjm-sort');
  const pages = query<HTMLInputElement>('jjm-pages');
  const scan = query<HTMLButtonElement>('jjm-scan');
  const reset = query<HTMLButtonElement>('jjm-reset');

  if (
    !checkbox ||
    !onSale ||
    !showSponsored ||
    !darkMode ||
    !count ||
    !priceMin ||
    !priceMax ||
    !weightMin ||
    !weightMax ||
    !brand ||
    !hideSellers ||
    !title ||
    !exclude ||
    !minRatings ||
    !minStars ||
    !minDiscount ||
    !hideSeen ||
    !clearSeen ||
    !sort ||
    !pages ||
    !scan ||
    !reset
  ) {
    return null;
  }

  return {
    root,
    checkbox,
    onSale,
    showSponsored,
    darkMode,
    count,
    priceMin,
    priceMax,
    weightMin,
    weightMax,
    brand,
    hideSellers,
    title,
    exclude,
    minRatings,
    minStars,
    minDiscount,
    hideSeen,
    clearSeen,
    sort,
    pages,
    scan,
    reset,
  };
}

export interface BarOptions {
  couponLabel?: string;
  showSaleFilter?: boolean;
  supportsRatings?: boolean;
  supportsWeight?: boolean;
  supportsSellers?: boolean;
}

export function createBar(doc: Document = document, options: BarOptions = {}): BarElements {
  ensureBarStyles(doc);

  const root = doc.createElement('div');
  root.id = BAR_ID;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'JarJarMazon filters');

  const makeInput = (
    id: string,
    type: 'number' | 'text',
    placeholder: string,
    className = '',
  ): HTMLInputElement => {
    const input = doc.createElement('input');
    input.id = id;
    input.className = `jjm-input ${className}`.trim();
    input.type = type;
    input.placeholder = placeholder;
    if (type === 'number') {
      input.min = '0';
      input.step = '1';
    }
    return input;
  };

  const brand = doc.createElement('span');
  brand.className = 'jjm-brand';
  brand.textContent = 'JarJarMazon';

  const label = doc.createElement('label');
  label.className = 'jjm-check';

  const checkbox = doc.createElement('input');
  checkbox.id = 'jjm-has-coupon';
  checkbox.type = 'checkbox';

  const labelText = doc.createElement('span');
  labelText.textContent = options.couponLabel ?? 'On sale';

  label.append(checkbox, labelText);

  const saleLabel = doc.createElement('label');
  saleLabel.className = 'jjm-check';
  saleLabel.hidden = options.showSaleFilter !== true;

  const onSale = doc.createElement('input');
  onSale.id = 'jjm-on-sale';
  onSale.type = 'checkbox';

  const saleText = doc.createElement('span');
  saleText.textContent = 'On sale';

  saleLabel.append(onSale, saleText);

  const sponsoredLabel = doc.createElement('label');
  sponsoredLabel.className = 'jjm-check';

  const showSponsored = doc.createElement('input');
  showSponsored.id = 'jjm-show-sponsored';
  showSponsored.type = 'checkbox';
  showSponsored.checked = false;

  const sponsoredText = doc.createElement('span');
  sponsoredText.textContent = 'Show sponsored';

  sponsoredLabel.append(showSponsored, sponsoredText);

  const darkLabel = doc.createElement('label');
  darkLabel.className = 'jjm-check';

  const darkMode = doc.createElement('input');
  darkMode.id = 'jjm-dark';
  darkMode.type = 'checkbox';

  const darkText = doc.createElement('span');
  darkText.textContent = 'Dark mode';

  darkLabel.append(darkMode, darkText);

  const count = doc.createElement('span');
  count.id = 'jjm-count';
  count.className = 'jjm-count';
  count.setAttribute('aria-live', 'polite');
  count.setAttribute('aria-atomic', 'true');
  count.textContent = '0 of 0 results have coupons';

  const pager = doc.createElement('div');
  pager.className = 'jjm-pager';

  const pagesLabel = doc.createElement('label');
  pagesLabel.className = 'jjm-pages-label';
  pagesLabel.htmlFor = 'jjm-pages';
  pagesLabel.textContent = 'Pages';

  const pages = makeInput('jjm-pages', 'number', '3', 'jjm-pages');
  pages.min = '1';
  pages.max = '10';
  pages.value = '3';
  pages.inputMode = 'numeric';
  pages.setAttribute('aria-label', 'Pages to scan');

  const scan = doc.createElement('button');
  scan.id = 'jjm-scan';
  scan.className = 'jjm-scan';
  scan.type = 'button';
  scan.setAttribute('aria-busy', 'false');
  scan.textContent = 'Scan';

  pager.append(pagesLabel, pages, scan);

  const reset = doc.createElement('button');
  reset.id = 'jjm-reset';
  reset.className = 'jjm-reset';
  reset.type = 'button';
  reset.textContent = 'Reset filters';

  const row = doc.createElement('div');
  row.className = 'jjm-row';

  const filters = doc.createElement('div');
  filters.className = 'jjm-filters';

  const field = (caption: string, ...controls: HTMLElement[]): HTMLDivElement => {
    const wrapper = doc.createElement('div');
    wrapper.className = 'jjm-field';

    const text = doc.createElement('span');
    text.className = 'jjm-label';
    text.textContent = caption;

    const controlWrap = doc.createElement('span');
    controlWrap.className = 'jjm-controls';
    controlWrap.append(...controls);

    wrapper.append(text, controlWrap);
    return wrapper;
  };

  const priceMin = makeInput('jjm-price-min', 'number', 'Min');
  priceMin.step = '0.01';
  priceMin.setAttribute('aria-label', 'Minimum price');

  const priceMax = makeInput('jjm-price-max', 'number', 'Max');
  priceMax.step = '0.01';
  priceMax.setAttribute('aria-label', 'Maximum price');

  const weightMin = makeInput('jjm-weight-min', 'number', 'Min', 'jjm-weight-input');
  weightMin.step = '0.1';
  weightMin.setAttribute('aria-label', 'Minimum weight in kilograms');
  weightMin.title =
    'Etsy only. Parsed from the listing title/card, e.g. 800g, 4.8kg, 2 lb 3 oz, or 800g–1.2kg.';

  const weightMax = makeInput('jjm-weight-max', 'number', 'Max', 'jjm-weight-input');
  weightMax.step = '0.1';
  weightMax.setAttribute('aria-label', 'Maximum weight in kilograms');
  weightMax.title = weightMin.title;

  if (options.supportsWeight !== true) {
    for (const input of [weightMin, weightMax]) {
      input.disabled = true;
      input.placeholder = 'n/a';
      input.title = 'Weight extraction is available on Etsy for now';
    }
  }

  const dash = doc.createElement('span');
  dash.className = 'jjm-dash';
  dash.textContent = '–';

  const brandInput = makeInput('jjm-brand', 'text', 'e.g. Anker', 'jjm-brand-input');
  brandInput.autocomplete = 'off';
  brandInput.title = 'Brand or shop name';
  brandInput.setAttribute('aria-label', 'Brand or shop name contains');

  const sellersInput = makeInput(
    'jjm-hide-sellers',
    'text',
    'e.g. MoonliDesigns',
    'jjm-sellers-input',
  );
  sellersInput.autocomplete = 'off';
  sellersInput.title = 'Separate shop names with commas';
  sellersInput.setAttribute('aria-label', 'Hide sellers by comma-separated shop names');

  if (options.supportsSellers !== true) {
    sellersInput.disabled = true;
    sellersInput.placeholder = 'n/a';
    sellersInput.title = 'Seller filtering is available on Etsy for now';
  }

  const titleInput = makeInput(
    'jjm-title',
    'text',
    'e.g. geode, agate',
    'jjm-title-input',
  );
  titleInput.autocomplete = 'off';
  titleInput.title = 'Separate terms with commas. Matches any term.';
  titleInput.setAttribute('aria-label', 'Title must include at least one comma-separated term');

  const excludeInput = makeInput(
    'jjm-exclude',
    'text',
    'e.g. used, mini',
    'jjm-exclude-input',
  );
  excludeInput.autocomplete = 'off';
  excludeInput.title = 'Separate terms with commas. Excludes any match.';
  excludeInput.setAttribute('aria-label', 'Exclude comma-separated terms from the product title');

  const minRatings = makeInput('jjm-min-ratings', 'number', 'e.g. 100');
  minRatings.setAttribute('aria-label', 'Minimum number of reviews');

  const minStars = makeInput('jjm-min-stars', 'number', 'e.g. 4.5', 'jjm-stars-input');
  minStars.max = '5';
  minStars.step = '0.1';
  minStars.setAttribute('aria-label', 'Minimum star rating');

  if (options.supportsRatings === false) {
    for (const input of [minRatings, minStars]) {
      input.disabled = true;
      input.placeholder = 'n/a';
      input.title = 'Ratings are not exposed on this site';
    }
  }

  const minDiscount = makeInput(
    'jjm-min-discount',
    'number',
    'e.g. 25',
    'jjm-discount-input',
  );
  minDiscount.max = '100';
  minDiscount.setAttribute('aria-label', 'Minimum discount percentage');

  const hideSeenLabel = doc.createElement('label');
  hideSeenLabel.className = 'jjm-check';

  const hideSeen = doc.createElement('input');
  hideSeen.id = 'jjm-hide-seen';
  hideSeen.type = 'checkbox';

  const hideSeenText = doc.createElement('span');
  hideSeenText.textContent = 'Hide seen';

  hideSeenLabel.append(hideSeen, hideSeenText);

  const clearSeen = doc.createElement('button');
  clearSeen.id = 'jjm-clear-seen';
  clearSeen.className = 'jjm-clear-seen';
  clearSeen.type = 'button';
  clearSeen.textContent = 'Clear seen history';
  clearSeen.title = 'Delete locally stored product history';

  const sort = doc.createElement('select');
  sort.id = 'jjm-sort';
  sort.className = 'jjm-select';
  sort.setAttribute('aria-label', 'Sort results');

  const sortChoices: Array<[string, string]> = [
    ['default', 'Default'],
    ['price-asc', 'Price: low to high'],
    ['price-desc', 'Price: high to low'],
    ['discount', 'Biggest discount'],
    ['rating', 'Top rated'],
  ];

  for (const [value, label] of sortChoices) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = label;
    sort.append(option);
  }

  const priceField = field('Price', priceMin, dash, priceMax);
  priceField.classList.add('jjm-field--range');

  const weightField = field('Weight (kg)', weightMin, dash, weightMax);
  weightField.classList.add('jjm-field--range');

  const minStarsField = field('Min rating', minStars);
  const minDiscountField = field('Min % off', minDiscount);
  const sortField = field('Sort', sort);
  sortField.classList.add('jjm-field--sort');

  const brandField = field('Brand', brandInput);
  const sellersField = field('Hide sellers', sellersInput);
  const titleField = field('Title includes', titleInput);
  const excludeField = field('Exclude', excludeInput);
  const minRatingsField = field('Min reviews', minRatings);

  const unavailable = (text: string): HTMLSpanElement => {
    const note = doc.createElement('span');
    note.className = 'jjm-field-note';
    note.textContent = text;
    return note;
  };

  if (options.supportsWeight !== true) {
    for (const element of [weightMin, weightMax, dash]) {
      element.hidden = true;
    }
    weightField.querySelector('.jjm-controls')?.append(unavailable('Not available here'));
  }

  if (options.supportsSellers !== true) {
    sellersInput.hidden = true;
    sellersField.querySelector('.jjm-controls')?.append(unavailable('Etsy only'));
  }

  if (options.supportsRatings === false) {
    for (const element of [minRatings, minStars]) {
      element.hidden = true;
    }
    minRatingsField.querySelector('.jjm-controls')?.append(unavailable('Not available here'));
    minStarsField.querySelector('.jjm-controls')?.append(unavailable('Not available here'));
  }

  const more = doc.createElement('details');
  more.className = 'jjm-more';

  const moreSummary = doc.createElement('summary');
  moreSummary.className = 'jjm-more-summary';
  moreSummary.textContent = 'More filters';

  const moreBody = doc.createElement('div');
  moreBody.className = 'jjm-more-body';
  moreBody.append(
    brandField,
    sellersField,
    titleField,
    excludeField,
    minRatingsField,
    sponsoredLabel,
    hideSeenLabel,
    clearSeen,
  );

  more.append(moreSummary, moreBody);

  filters.append(
    priceField,
    weightField,
    label,
    saleLabel,
    minDiscountField,
    minStarsField,
    sortField,
    more,
  );

  row.append(brand, count, pager, reset, darkLabel);
  root.append(row, filters);

  return {
    root,
    checkbox,
    onSale,
    showSponsored,
    darkMode,
    count,
    priceMin,
    priceMax,
    weightMin,
    weightMax,
    brand: brandInput,
    hideSellers: sellersInput,
    title: titleInput,
    exclude: excludeInput,
    minRatings,
    minStars,
    minDiscount,
    hideSeen,
    clearSeen,
    sort,
    pages,
    scan,
    reset,
  };
}

export function updateBarCount(
  bar: BarElements,
  total: number,
  coupons: number,
  dealWord: 'coupons' | 'discounts' = 'coupons',
): void {
  const resultWord = total === 1 ? 'result' : 'results';
  const verb = coupons === 1 ? 'has' : 'have';
  const noun = coupons === 1 ? dealWord.slice(0, -1) : dealWord;
  const text = `${coupons} of ${total} ${resultWord} ${verb} ${noun}`;

  if (bar.count.textContent !== text) {
    bar.count.textContent = text;
  }
}

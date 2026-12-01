import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createPanel,
  renderHits,
  setPanelColumns,
  setPanelSummary,
} from '../src/content/panel';
import type { ProductHit } from '../src/content/scan-pages';

const BASE_HIT: ProductHit = {
  asin: 'B0JJMCOUP01',
  title: 'Anker USB-C to USB-C Cable',
  price: '$9.99',
  listPrice: '$12.99',
  coupon: 'Coupon price $8.54',
  hasCoupon: true,
  sponsored: false,
  rating: '4.7',
  reviews: '86',
  bought: '300+ bought in past month',
  delivery: 'FREE delivery Mon, Nov 30',
  image: '',
  prime: true,
  page: 1,
  url: 'https://www.amazon.com/dp/B0JJMCOUP01',
};

beforeEach(() => {
  document.body.replaceChildren();
});

function mount() {
  const panel = createPanel(document);
  document.body.append(panel.root);
  return panel;
}

describe('renderHits', () => {
  test('explains how many scanned products are shown and exposes filter chips', () => {
    const panel = mount();
    const remove = vi.fn();

    setPanelSummary(panel, 1, 60, [
      { label: 'Sponsored hidden', onRemove: remove },
      { label: 'Seen hidden (52)', onRemove: () => undefined },
    ]);

    expect(panel.summary.hidden).toBe(false);
    expect(panel.summaryText.textContent).toBe('Showing 1 of 60 scanned');
    expect(panel.summaryChips.querySelectorAll('.jjm-results-chip')).toHaveLength(2);

    panel.summaryChips
      .querySelector<HTMLButtonElement>('.jjm-results-chip-remove')
      ?.click();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('offers Clear filters in the empty state', () => {
    const panel = mount();
    const onClearFilters = vi.fn();

    renderHits(panel, [], { onClearFilters });

    expect(document.querySelector('.jjm-hits-empty-copy')?.textContent).toBe(
      'No products match the active filters.',
    );

    document
      .querySelector<HTMLButtonElement>('.jjm-hits-empty-clear')
      ?.click();
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  test('applies the selected number of columns to the results grid', () => {
    const panel = mount();

    setPanelColumns(panel, '3');
    expect(panel.columns.value).toBe('3');
    expect(panel.list.style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');

    setPanelColumns(panel, 'auto');
    expect(panel.columns.value).toBe('auto');
    expect(panel.list.style.gridTemplateColumns).toBe('');
  });

  test('splits a "Coupon price" badge into label and enlarged price', () => {
    const panel = mount();
    renderHits(panel, [BASE_HIT]);

    expect(document.querySelector('.jjm-hit-coupon-label')?.textContent).toBe('Coupon price');
    expect(document.querySelector('.jjm-hit-coupon-price')?.textContent).toBe('$8.54');
  });

  test('puts the image in a media block and the title below it', () => {
    const panel = mount();
    renderHits(panel, [
      { ...BASE_HIT, image: 'https://m.media-amazon.com/images/I/example.jpg' },
      { ...BASE_HIT, asin: 'B0JJMNOIMG', image: '' },
    ]);

    const cards = [...document.querySelectorAll<HTMLElement>('.jjm-hit')];
    expect(cards[0]?.classList.contains('jjm-hit--image')).toBe(true);
    expect(
      cards[0]?.querySelector<HTMLElement>('.jjm-hit-media .jjm-hit-bg')?.style
        .backgroundImage,
    ).toContain('media-amazon.com');
    expect(cards[0]?.querySelector('.jjm-hit-media .jjm-hit-title')).toBeNull();
    expect(cards[0]?.querySelector('.jjm-hit-body .jjm-hit-title')).not.toBeNull();
    expect(cards[0]?.querySelector('.jjm-hit-media .jjm-hit-price')).not.toBeNull();
    expect(cards[1]?.classList.contains('jjm-hit--image')).toBe(false);
    expect(cards[1]?.querySelector('.jjm-hit-bg')).toBeNull();
    expect(cards[1]?.querySelector('.jjm-hit-body .jjm-hit-price')).not.toBeNull();
  });

  test('loads the hovered Etsy listing gallery on hover', async () => {
    const panel = mount();
    const gallery = [
      'https://i.etsystatic.com/1/a.jpg',
      'https://i.etsystatic.com/1/b.jpg',
    ];

    renderHits(
      panel,
      [
        {
          ...BASE_HIT,
          asin: '111111',
          site: 'etsy',
          image: 'https://i.etsystatic.com/1/primary.jpg',
        },
        {
          ...BASE_HIT,
          asin: '333333',
          site: 'amazon',
          image: 'https://m.media-amazon.com/x.jpg',
        },
      ],
      { loadGallery: async () => gallery },
    );

    const card = document.querySelector<HTMLElement>('.jjm-hit--etsy');
    expect(card?.querySelectorAll('.jjm-hit-thumb')).toHaveLength(0);

    card?.dispatchEvent(new MouseEvent('mouseenter'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(card?.querySelectorAll('.jjm-hit-thumb')).toHaveLength(2);
    expect(document.querySelector('.jjm-hit--amazon .jjm-hit-thumbs')).toBeNull();
  });

  test('opens the large gallery from a card click, but not from Hide', () => {
    const panel = mount();
    const onOpenGallery = vi.fn();
    const onHide = vi.fn();

    renderHits(
      panel,
      [
        {
          ...BASE_HIT,
          site: 'etsy',
          image: 'https://i.etsystatic.com/1/r/il/aaaa/111/il_300x300.111_aaaa.jpg',
        },
      ],
      { onOpenGallery, onHide },
    );

    const card = document.querySelector<HTMLAnchorElement>('.jjm-hit');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    card?.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(onOpenGallery).toHaveBeenCalledTimes(1);

    document.querySelector<HTMLElement>('.jjm-hit-hide')?.click();
    expect(onHide).toHaveBeenCalledTimes(1);
    expect(onOpenGallery).toHaveBeenCalledTimes(1);
  });

  test('renders a hide control that reports the hit', () => {
    const panel = mount();
    const onHide = vi.fn();
    renderHits(panel, [BASE_HIT], { onHide });

    const hide = document.querySelector<HTMLElement>('.jjm-hit-hide');
    expect(hide).not.toBeNull();
    hide?.click();

    expect(onHide).toHaveBeenCalledWith(BASE_HIT);
    expect(document.querySelector('.jjm-results-unhide')).not.toBeNull();
  });

  test('renders selectable variants with prices and a spread marker', () => {
    const panel = mount();
    renderHits(panel, [
      {
        ...BASE_HIT,
        site: 'etsy',
        variants: [
          { label: 'Small / 2oz', price: 1.99 },
          { label: 'Medium / 2lb', price: 39.99 },
        ],
      },
    ]);

    expect(document.querySelectorAll('.jjm-hit-variant')).toHaveLength(2);
    expect(document.querySelector('.jjm-hit-variant-price')?.textContent).toBe('$1.99');
    expect(
      document.querySelector('.jjm-hit-variants--spread'),
    ).not.toBeNull();
    expect(document.querySelector('.jjm-hit-variant-header')?.textContent).toContain(
      '$1.99–$39.99',
    );
  });

  test('renders product video with muted autoplay settings', () => {
    const panel = mount();
    renderHits(panel, [
      {
        ...BASE_HIT,
        site: 'etsy',
        image: 'https://i.etsystatic.com/1/x.jpg',
        videoUrl: 'https://v.etsystatic.com/1/clip.mp4',
      },
    ]);

    const video = document.querySelector<HTMLVideoElement>('video.jjm-hit-video');
    expect(video).not.toBeNull();
    expect(video?.autoplay).toBe(true);
    expect(video?.muted).toBe(true);
    expect(video?.loop).toBe(true);
    expect(video?.querySelector('source')?.getAttribute('src')).toBe(
      'https://v.etsystatic.com/1/clip.mp4',
    );
  });

  test('shows seen/new status and the lowest price seen', () => {
    const panel = mount();
    renderHits(panel, [
      { ...BASE_HIT, seen: true, lowestSeen: '$7.99' },
      { ...BASE_HIT, asin: 'B0JJMNEW001', seen: false },
    ]);

    expect(document.querySelectorAll('.jjm-hit-status.is-seen')).toHaveLength(1);
    expect(document.querySelectorAll('.jjm-hit-status.is-new')).toHaveLength(1);
    expect(document.querySelector('.jjm-hit-lowest')?.textContent).toBe('Lowest seen $7.99');
  });

  test('keeps other coupon wording intact', () => {
    const panel = mount();
    renderHits(panel, [{ ...BASE_HIT, coupon: 'Save 10% with coupon' }]);

    expect(document.querySelector('.jjm-hit-coupon-price')).toBeNull();
    expect(document.querySelector('.jjm-hit-coupon')?.textContent).toBe('Save 10% with coupon');
  });
});

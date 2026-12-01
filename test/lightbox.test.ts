import { beforeEach, describe, expect, test } from 'vitest';
import { fullSizeImage, openLightbox } from '../src/content/lightbox';

const ETSY_A = 'https://i.etsystatic.com/1/r/il/aaaa/111/il_300x300.111_aaaa.jpg';
const ETSY_B = 'https://i.etsystatic.com/1/r/il/bbbb/222/il_340x270.222_bbbb.jpg';

beforeEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.overflow = '';
  document.getElementById('jjm-lightbox')?.remove();
});

describe('product lightbox', () => {
  test('upscales Etsy and eBay thumbnails without dropping the filename', () => {
    expect(fullSizeImage(ETSY_A)).toBe(
      'https://i.etsystatic.com/1/r/il/aaaa/111/il_1588xN.111_aaaa.jpg',
    );
    expect(fullSizeImage('https://i.ebayimg.com/images/g/abc/s-l500.jpg')).toBe(
      'https://i.ebayimg.com/images/g/abc/s-l1600.jpg',
    );
    expect(fullSizeImage('https://example.com/image.jpg')).toBe(
      'https://example.com/image.jpg',
    );
  });

  test('shows all images, navigates with arrows, and closes from the backdrop', () => {
    const handle = openLightbox({
      title: 'Septarian egg',
      price: '$108.75',
      url: 'https://www.etsy.com/listing/1/egg',
      images: [ETSY_A, ETSY_B],
    });

    expect(handle.root.isConnected).toBe(true);
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.querySelector<HTMLImageElement>('.jjm-lightbox-image')?.src).toBe(
      fullSizeImage(ETSY_A),
    );
    expect(document.querySelectorAll('.jjm-lightbox-thumb')).toHaveLength(2);
    expect(document.querySelector('.jjm-lightbox-counter')?.textContent).toBe('1 / 2');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(document.querySelector('.jjm-lightbox-counter')?.textContent).toBe('2 / 2');
    expect(document.querySelector<HTMLImageElement>('.jjm-lightbox-image')?.src).toBe(
      fullSizeImage(ETSY_B),
    );

    handle.root.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.getElementById('jjm-lightbox')).toBeNull();
    expect(document.documentElement.style.overflow).toBe('');
  });

  test('adds late-arriving gallery images and closes with the X button', async () => {
    let resolveGallery: (urls: string[]) => void = () => undefined;
    const moreImages = new Promise<string[]>((resolve) => {
      resolveGallery = resolve;
    });

    openLightbox({
      title: 'Late gallery',
      price: '$10.00',
      url: 'https://www.etsy.com/listing/1/egg',
      images: [ETSY_A],
      moreImages,
    });

    expect(document.querySelectorAll('.jjm-lightbox-thumb')).toHaveLength(1);

    resolveGallery([ETSY_B]);
    await moreImages;
    await Promise.resolve();

    expect(document.querySelectorAll('.jjm-lightbox-thumb')).toHaveLength(2);

    document
      .querySelector<HTMLButtonElement>('.jjm-lightbox-close')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.getElementById('jjm-lightbox')).toBeNull();
  });

  test('renders a video slide when the listing has one', () => {
    openLightbox({
      title: 'Video listing',
      price: '$20.00',
      url: 'https://www.etsy.com/listing/1/video',
      images: [ETSY_A],
      videoUrl: 'https://v.etsystatic.com/video.mp4',
    });

    expect(document.querySelector('.jjm-lightbox-video')).toBeNull();
    expect(document.querySelector('.jjm-lightbox-counter')?.textContent).toBe('1 / 2');
    expect(document.querySelectorAll('.jjm-lightbox-thumb.is-video')).toHaveLength(1);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(document.querySelector('.jjm-lightbox-video')).not.toBeNull();
    expect(document.querySelector('.jjm-lightbox-counter')?.textContent).toBe('2 / 2');
  });
});

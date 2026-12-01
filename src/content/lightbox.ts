export const LIGHTBOX_ID = 'jjm-lightbox';

export interface LightboxData {
  title: string;
  price: string;
  listPrice?: string;
  url: string;
  /** Primary image plus any already-cached gallery images. */
  images: readonly string[];
  videoUrl?: string;
  /** Additional gallery images, fetched after the lightbox opens. */
  moreImages?: Promise<readonly string[]>;
}

export interface LightboxHandle {
  root: HTMLElement;
  close(): void;
}

interface Slide {
  kind: 'image' | 'video';
  url: string;
}

/** Etsy and eBay thumbnail URLs carry a size segment; request the big one. */
export function fullSizeImage(raw: string): string {
  if (!raw) {
    return '';
  }

  try {
    const url = new URL(raw);

    if (/(^|\.)etsystatic\.com$/i.test(url.hostname)) {
      const marker = url.pathname.lastIndexOf('/il_');
      if (marker >= 0) {
        const filename = url.pathname.slice(marker + 1);
        const dot = filename.indexOf('.');
        if (dot > 0) {
          url.pathname = `${url.pathname.slice(0, marker + 1)}il_1588xN${filename.slice(dot)}`;
        }
      }
    } else if (/(^|\.)ebayimg\.com$/i.test(url.hostname)) {
      url.pathname = url.pathname.replace(
        /\/s-l\d+\.(jpg|jpeg|webp|png)$/i,
        '/s-l1600.$1',
      );
    }

    return url.toString();
  } catch {
    return raw;
  }
}

/**
 * A cinematic, keyboard-friendly gallery over the scan results. Clicking the
 * backdrop or pressing Escape closes it; arrows and thumbnails move between
 * full-resolution images and the listing video.
 */
export function openLightbox(data: LightboxData, doc: Document = document): LightboxHandle {
  doc.getElementById(LIGHTBOX_ID)?.remove();

  const root = doc.createElement('div');
  root.id = LIGHTBOX_ID;
  root.className = 'jjm-lightbox';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Product image gallery');

  const panel = doc.createElement('div');
  panel.className = 'jjm-lightbox-panel';

  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'jjm-lightbox-close';
  close.setAttribute('aria-label', 'Close gallery');
  close.textContent = '×';

  const stage = doc.createElement('div');
  stage.className = 'jjm-lightbox-stage';

  const media = doc.createElement('div');
  media.className = 'jjm-lightbox-media';

  const prev = doc.createElement('button');
  prev.type = 'button';
  prev.className = 'jjm-lightbox-nav jjm-lightbox-prev';
  prev.setAttribute('aria-label', 'Previous image');
  prev.textContent = '‹';

  const next = doc.createElement('button');
  next.type = 'button';
  next.className = 'jjm-lightbox-nav jjm-lightbox-next';
  next.setAttribute('aria-label', 'Next image');
  next.textContent = '›';

  const counter = doc.createElement('span');
  counter.className = 'jjm-lightbox-counter';

  stage.append(media, prev, next, counter);

  const info = doc.createElement('div');
  info.className = 'jjm-lightbox-info';

  const title = doc.createElement('strong');
  title.className = 'jjm-lightbox-title';
  title.textContent = data.title;

  const priceRow = doc.createElement('div');
  priceRow.className = 'jjm-lightbox-price-row';
  const price = doc.createElement('span');
  price.className = 'jjm-lightbox-price';
  price.textContent = data.price || 'See price';
  priceRow.append(price);

  if (data.listPrice) {
    const list = doc.createElement('span');
    list.className = 'jjm-lightbox-list';
    list.textContent = data.listPrice;
    priceRow.append(list);
  }

  const actions = doc.createElement('div');
  actions.className = 'jjm-lightbox-actions';

  const link = doc.createElement('a');
  link.className = 'jjm-lightbox-link';
  link.href = data.url;
  link.target = '_blank';
  link.rel = 'noreferrer noopener';
  link.textContent = 'Open listing ↗';

  const loading = doc.createElement('span');
  loading.className = 'jjm-lightbox-loading';
  loading.textContent = 'Loading gallery…';

  actions.append(link, loading);

  const thumbs = doc.createElement('div');
  thumbs.className = 'jjm-lightbox-thumbs';
  thumbs.setAttribute('aria-label', 'Gallery thumbnails');

  info.append(title, priceRow, actions);
  panel.append(close, stage, info, thumbs);
  root.append(panel);

  const previousFocus = doc.activeElement;
  const previousOverflow = doc.documentElement.style.overflow;
  let slides: Slide[] = [];
  let current = 0;
  let closed = false;
  let video: HTMLVideoElement | null = null;
  const seen = new Set<string>();

  const addImages = (urls: readonly string[]): void => {
    for (const raw of urls) {
      const url = fullSizeImage(raw);
      if (!url || seen.has(url)) {
        continue;
      }
      seen.add(url);
      slides.push({ kind: 'image', url });
    }
  };

  addImages(data.images);

  if (data.videoUrl) {
    slides.push({ kind: 'video', url: data.videoUrl });
  }

  const pauseVideo = (): void => {
    if (video) {
      video.pause();
      video = null;
    }
  };

  const syncThumbs = (): void => {
    thumbs.replaceChildren();

    slides.forEach((slide, index) => {
      const thumb = doc.createElement('button');
      thumb.type = 'button';
      thumb.className = 'jjm-lightbox-thumb';
      thumb.classList.toggle('is-active', index === current);
      thumb.setAttribute(
        'aria-label',
        slide.kind === 'video' ? 'Show listing video' : `Show image ${index + 1}`,
      );

      if (slide.kind === 'video') {
        thumb.classList.add('is-video');
        const poster = data.images[0];
        if (poster) {
          thumb.style.backgroundImage = `url(${JSON.stringify(fullSizeImage(poster))})`;
        }
        const badge = doc.createElement('span');
        badge.className = 'jjm-lightbox-play';
        badge.setAttribute('aria-hidden', 'true');
        badge.textContent = '▶';
        thumb.append(badge);
      } else {
        thumb.style.backgroundImage = `url(${JSON.stringify(slide.url)})`;
      }

      thumb.addEventListener('click', () => show(index));
      thumbs.append(thumb);
    });
  };

  const show = (index: number): void => {
    if (closed) {
      return;
    }

    if (slides.length === 0) {
      media.replaceChildren();
      const empty = doc.createElement('span');
      empty.className = 'jjm-lightbox-empty';
      empty.textContent = 'Loading gallery…';
      media.append(empty);
      counter.textContent = '';
      prev.disabled = true;
      next.disabled = true;
      return;
    }

    current = (index + slides.length) % slides.length;
    const slide = slides[current] as Slide;
    pauseVideo();
    media.replaceChildren();

    if (slide.kind === 'video') {
      const element = doc.createElement('video');
      element.className = 'jjm-lightbox-video';
      element.src = slide.url;
      element.muted = true;
      element.loop = true;
      element.autoplay = true;
      element.playsInline = true;
      element.controls = true;
      element.disablePictureInPicture = true;
      video = element;
      media.append(element);
    } else {
      const image = doc.createElement('img');
      image.className = 'jjm-lightbox-image';
      image.src = slide.url;
      image.alt = data.title;
      media.append(image);
    }

    counter.textContent = slides.length > 1 ? `${current + 1} / ${slides.length}` : '';
    prev.disabled = slides.length < 2;
    next.disabled = slides.length < 2;

    for (const [index, thumb] of [...thumbs.children].entries()) {
      thumb.classList.toggle('is-active', index === current);
    }
  };

  const closeLightbox = (): void => {
    if (closed) {
      return;
    }

    closed = true;
    pauseVideo();
    doc.removeEventListener('keydown', onKeyDown);
    doc.documentElement.style.overflow = previousOverflow;
    root.remove();

    if (previousFocus instanceof HTMLElement) {
      previousFocus.focus({ preventScroll: true });
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeLightbox();
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      show(current - 1);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      show(current + 1);
    }
  };

  root.addEventListener('click', (event) => {
    if (event.target === root) {
      closeLightbox();
    }
  });
  close.addEventListener('click', closeLightbox);
  prev.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));

  syncThumbs();
  show(0);

  if (data.moreImages) {
    loading.hidden = false;
    void data.moreImages
      .then((urls) => {
        if (closed) {
          return;
        }
        addImages(urls);
        syncThumbs();
        show(current);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!closed) {
          loading.hidden = true;
        }
      });
  } else {
    loading.hidden = true;
  }

  doc.documentElement.style.overflow = 'hidden';
  doc.addEventListener('keydown', onKeyDown);
  (doc.body ?? doc.documentElement).append(root);
  close.focus({ preventScroll: true });

  return { root, close: closeLightbox };
}

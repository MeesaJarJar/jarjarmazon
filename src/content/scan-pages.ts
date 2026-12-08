import type { ProductHit, ScanProgress, ScanResult, SiteAdapter } from './types';

export type { ProductHit };

export const MAX_PAGES = 20;
/** Keep remote page fetches polite: at least 3 seconds apart. */
export const PAGE_FETCH_DELAY_MS = 3000;

export interface ScanOptions {
  site: SiteAdapter;
  currentUrl: string;
  pages: number;
  doc?: Document;
  /** Predicate applied to every extracted product; the caller owns all filtering. */
  includeHit?: (hit: ProductHit) => boolean;
  delayMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: ScanProgress) => void;
  fetchImpl?: typeof fetch;
}

export function buildPageUrl(currentUrl: string, page: number): string {
  const url = new URL(currentUrl);
  url.searchParams.set('page', String(page));
  return url.toString();
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = (): void => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Walks the first `pages` search-result pages of the active site adapter and
 * keeps every product accepted by `includeHit`. Page 1 is reused from the
 * rendered document; later pages are fetched sequentially with a delay.
 */
export async function fetchScanPages(options: ScanOptions): Promise<ScanResult> {
  const site = options.site;
  const total = Math.min(Math.max(1, Math.floor(options.pages)), MAX_PAGES);
  const fetchImpl = options.fetchImpl ?? fetch;
  const delayMs = options.delayMs ?? PAGE_FETCH_DELAY_MS;
  const hits = new Map<string, ProductHit>();
  const all = new Map<string, ProductHit>();
  const errors: string[] = [];
  let done = 0;

  const add = (list: ProductHit[]): void => {
    for (const hit of list) {
      if (!all.has(hit.asin)) {
        all.set(hit.asin, hit);
      }
      if (options.includeHit && !options.includeHit(hit)) {
        continue;
      }
      if (!hits.has(hit.asin)) {
        hits.set(hit.asin, hit);
      }
    }
  };

  if (options.doc) {
    add(site.extractHits(options.doc, 1));
  }
  done += 1;
  options.onProgress?.({ done, total, hits: hits.size });

  for (let page = 2; page <= total; page += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    try {
      await sleep(delayMs, options.signal);

      const response = await fetchImpl(site.buildPageUrl(options.currentUrl, page), {
        credentials: 'include',
        headers: { accept: 'text/html' },
        signal: options.signal,
      });

      if (!response.ok) {
        errors.push(`Page ${page}: HTTP ${response.status}`);
        continue;
      }

      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');

      if (site.isBotCheck(doc)) {
        errors.push(`Page ${page}: the site returned a bot check`);
        continue;
      }

      add(site.extractHits(doc, page));
    } catch (error) {
      if (options.signal?.aborted) {
        throw error;
      }
      errors.push(`Page ${page}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      done += 1;
      options.onProgress?.({ done, total, hits: hits.size });
    }
  }

  return { hits: [...hits.values()], all: [...all.values()], errors };
}

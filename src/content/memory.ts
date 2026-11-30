export interface PricePoint {
  /** Epoch milliseconds. */
  t: number;
  /** Sticker price at observation time. */
  price: number | null;
  /** Coupon-adjusted price at observation time. */
  effective: number | null;
}

export interface ProductRecord {
  asin: string;
  title: string;
  firstSeen: number;
  lastSeen: number;
  firstPrice: number | null;
  lastPrice: number | null;
  lowest: number | null;
  highest: number | null;
  observations: PricePoint[];
}

export interface RecordInput {
  asin: string;
  title: string;
  price: number | null;
  effective: number | null;
}

const KEY = 'jarjarmazon:memory:v1';
const MAX_PRODUCTS = 2000;
const MAX_OBSERVATIONS = 40;
const REPEAT_INTERVAL_MS = 6 * 60 * 60 * 1000;
const SAVE_DEBOUNCE_MS = 400;

export interface MemoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): MemoryStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function sanitize(raw: unknown): Record<string, ProductRecord> {
  if (!raw || typeof raw !== 'object') {
    return {};
  }

  const out: Record<string, ProductRecord> = {};

  for (const [asin, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') {
      continue;
    }
    const record = value as Partial<ProductRecord>;
    if (typeof record.asin !== 'string' || typeof record.title !== 'string') {
      continue;
    }

    const observations = Array.isArray(record.observations)
      ? record.observations
          .filter((point): point is PricePoint => !!point && typeof point.t === 'number')
          .slice(-MAX_OBSERVATIONS)
          .map((point) => ({
            t: point.t,
            price: asNumber(point.price),
            effective: asNumber(point.effective),
          }))
      : [];

    out[asin] = {
      asin: record.asin,
      title: record.title.slice(0, 300),
      firstSeen: asNumber(record.firstSeen) ?? Date.now(),
      lastSeen: asNumber(record.lastSeen) ?? Date.now(),
      firstPrice: asNumber(record.firstPrice),
      lastPrice: asNumber(record.lastPrice),
      lowest: asNumber(record.lowest),
      highest: asNumber(record.highest),
      observations,
    };
  }

  return out;
}

/**
 * Local-only product memory: first/last seen timestamps, first/last price,
 * observed low/high, and a capped list of price observations per ASIN.
 */
export class ProductMemory {
  private data: Record<string, ProductRecord>;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly storage: MemoryStorage | undefined = defaultStorage(),
    private readonly now: () => number = Date.now,
  ) {
    this.data = this.load();
  }

  private load(): Record<string, ProductRecord> {
    try {
      const raw = this.storage?.getItem(KEY);
      return raw ? sanitize(JSON.parse(raw)) : {};
    } catch {
      return {};
    }
  }

  has(asin: string): boolean {
    return Object.hasOwn(this.data, asin);
  }

  get(asin: string): ProductRecord | undefined {
    return this.data[asin];
  }

  count(): number {
    return Object.keys(this.data).length;
  }

  /** ASINs known before the current page session started. */
  snapshot(): Set<string> {
    return new Set(Object.keys(this.data));
  }

  record(input: RecordInput): { record: ProductRecord; isNew: boolean } {
    const timestamp = this.now();
    const isNew = !this.has(input.asin);
    const stored = this.data[input.asin];

    const record: ProductRecord = stored ?? {
      asin: input.asin,
      title: input.title.slice(0, 300),
      firstSeen: timestamp,
      lastSeen: timestamp,
      firstPrice: input.price,
      lastPrice: input.price,
      lowest: input.price,
      highest: input.price,
      observations: [],
    };

    if (!isNew) {
      record.lastSeen = timestamp;
      if (input.title) {
        record.title = input.title.slice(0, 300);
      }
      record.lastPrice = input.price ?? record.lastPrice;
      if (input.price !== null) {
        record.lowest =
          record.lowest === null ? input.price : Math.min(record.lowest, input.price);
        record.highest =
          record.highest === null ? input.price : Math.max(record.highest, input.price);
      }
    }

    const last = record.observations.at(-1);
    const changed = !last || last.price !== input.price;
    const stale = !last || timestamp - last.t >= REPEAT_INTERVAL_MS;

    if (isNew || changed || stale) {
      record.observations.push({ t: timestamp, price: input.price, effective: input.effective });
      if (record.observations.length > MAX_OBSERVATIONS) {
        record.observations = record.observations.slice(-MAX_OBSERVATIONS);
      }
    }

    this.data[input.asin] = record;

    if (Object.keys(this.data).length > MAX_PRODUCTS) {
      const oldest = Object.values(this.data)
        .sort((a, b) => a.lastSeen - b.lastSeen)
        .slice(0, Object.keys(this.data).length - MAX_PRODUCTS);
      for (const entry of oldest) {
        delete this.data[entry.asin];
      }
    }

    this.save();
    return { record, isNew };
  }

  clear(): void {
    this.data = {};
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.persist();
  }

  flush(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.persist();
  }

  private save(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.persist();
    }, SAVE_DEBOUNCE_MS);
  }

  private persist(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // A full or blocked store must never break filtering.
    }
  }
}

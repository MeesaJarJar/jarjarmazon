const KEY = 'jarjarmazon:hidden:v1';
const MAX_IDS = 5000;

function storageOrUndefined(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** Locally persisted set of listing IDs the user never wants to see again. */
export class HiddenItems {
  private ids: Set<string>;

  constructor(private readonly storage: Storage | undefined = storageOrUndefined()) {
    this.ids = this.load();
  }

  private load(): Set<string> {
    try {
      const raw = this.storage?.getItem(KEY);
      if (!raw) {
        return new Set();
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return new Set();
      }
      return new Set(
        parsed.filter((value): value is string => typeof value === 'string').slice(-MAX_IDS),
      );
    } catch {
      return new Set();
    }
  }

  has(id: string): boolean {
    return id !== '' && this.ids.has(id);
  }

  add(id: string): void {
    if (!id) {
      return;
    }
    this.ids.add(id);

    if (this.ids.size > MAX_IDS) {
      this.ids = new Set([...this.ids].slice(-MAX_IDS));
    }

    this.persist();
  }

  clear(): void {
    this.ids.clear();
    this.persist();
  }

  size(): number {
    return this.ids.size;
  }

  private persist(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify([...this.ids]));
    } catch {
      // Storage full or blocked: hiding still applies for this page session.
    }
  }
}

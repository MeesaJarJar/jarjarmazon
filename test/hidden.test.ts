import { describe, expect, test } from 'vitest';
import { HiddenItems } from '../src/content/hidden';

function memoryStorage(): Storage {
  const values: Record<string, string> = {};
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => {
      values[key] = value;
    },
    removeItem: (key: string) => {
      delete values[key];
    },
    clear: () => {
      for (const key of Object.keys(values)) delete values[key];
    },
    key: (index: number) => Object.keys(values)[index] ?? null,
    get length() {
      return Object.keys(values).length;
    },
  } as Storage;
}

describe('HiddenItems', () => {
  test('adds, persists across instances and clears', () => {
    const storage = memoryStorage();
    const hidden = new HiddenItems(storage);

    expect(hidden.has('123')).toBe(false);
    hidden.add('123');
    expect(hidden.has('123')).toBe(true);
    expect(hidden.size()).toBe(1);

    const reloaded = new HiddenItems(storage);
    expect(reloaded.has('123')).toBe(true);

    reloaded.clear();
    expect(reloaded.size()).toBe(0);
    expect(new HiddenItems(storage).size()).toBe(0);
  });

  test('ignores empty ids and bad storage data', () => {
    const storage = memoryStorage();
    storage.setItem('jarjarmazon:hidden:v1', '{bad json');
    const hidden = new HiddenItems(storage);
    hidden.add('');
    expect(hidden.size()).toBe(0);
  });
});

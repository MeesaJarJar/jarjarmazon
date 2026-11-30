import { describe, expect, test } from 'vitest';
import { ProductMemory, type MemoryStorage } from '../src/content/memory';

function memoryStorage(): MemoryStorage & { values: Record<string, string> } {
  const values: Record<string, string> = {};

  return {
    values,
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value;
    },
  };
}

describe('ProductMemory', () => {
  test('tracks first/last seen, prices and observed low/high', () => {
    const storage = memoryStorage();
    let now = 1_000;
    const memory = new ProductMemory(storage, () => now);

    const first = memory.record({
      asin: 'B0JJMCOUP01',
      title: 'Anker USB-C Cable',
      price: 9.99,
      effective: 8.54,
    });

    expect(first.isNew).toBe(true);
    expect(first.record.firstSeen).toBe(1_000);
    expect(first.record.observations).toEqual([{ t: 1_000, price: 9.99, effective: 8.54 }]);

    now = 2_000;
    const second = memory.record({
      asin: 'B0JJMCOUP01',
      title: 'Anker USB-C Cable (renamed)',
      price: 8.49,
      effective: 8.49,
    });

    expect(second.isNew).toBe(false);
    expect(second.record.firstSeen).toBe(1_000);
    expect(second.record.lastSeen).toBe(2_000);
    expect(second.record.lowest).toBe(8.49);
    expect(second.record.highest).toBe(9.99);
    expect(second.record.title).toBe('Anker USB-C Cable (renamed)');
    expect(second.record.observations).toHaveLength(2);
  });

  test('does not append duplicate observations within the repeat window', () => {
    const storage = memoryStorage();
    let now = 1_000;
    const memory = new ProductMemory(storage, () => now);

    memory.record({ asin: 'B0JJMPLAIN1', title: 'Plain', price: 5, effective: 5 });
    now += 60_000;
    memory.record({ asin: 'B0JJMPLAIN1', title: 'Plain', price: 5, effective: 5 });

    expect(memory.get('B0JJMPLAIN1')?.observations).toHaveLength(1);
  });

  test('persists across instances and can be cleared', () => {
    const storage = memoryStorage();
    const memory = new ProductMemory(storage, () => 5_000);
    memory.record({ asin: 'B0JJMCOUP02', title: 'Sabrent', price: 21.99, effective: 20.23 });
    memory.flush();

    const reloaded = new ProductMemory(storage, () => 6_000);
    expect(reloaded.has('B0JJMCOUP02')).toBe(true);
    expect(reloaded.get('B0JJMCOUP02')?.firstSeen).toBe(5_000);
    expect(reloaded.snapshot()).toEqual(new Set(['B0JJMCOUP02']));

    reloaded.clear();
    expect(reloaded.count()).toBe(0);

    const afterClear = new ProductMemory(storage, () => 7_000);
    expect(afterClear.count()).toBe(0);
  });
});

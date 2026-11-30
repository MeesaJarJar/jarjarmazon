export interface WeightRange {
  minKg: number;
  maxKg: number;
  label: string;
  evidence: string;
}

const UNIT_KG: Record<string, number> = {
  mg: 0.000001,
  g: 0.001,
  gram: 0.001,
  grams: 0.001,
  kg: 1,
  kgs: 1,
  kilogram: 1,
  kilograms: 1,
  lb: 0.45359237,
  lbs: 0.45359237,
  pound: 0.45359237,
  pounds: 0.45359237,
  oz: 0.028349523125,
  ounce: 0.028349523125,
  ounces: 0.028349523125,
};

const UNIT = '(mg|kgs?|kilograms?|grams?|g|lbs?|pounds?|oz|ounces?)';

function toNumber(raw: string): number | null {
  const trimmed = raw.trim();

  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) {
    const value = Number.parseFloat(trimmed.replace(/,/g, ''));
    return Number.isFinite(value) ? value : null;
  }

  const cleaned = trimmed.replace(',', '.');
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) ? value : null;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function formatKg(kg: number): string {
  if (kg >= 1) {
    return `${round(kg, 2)} kg`;
  }
  if (kg >= 0.001) {
    return `${Math.round(kg * 1000)} g`;
  }
  return `${round(kg * 1_000_000, 2)} mg`;
}

function accept(minKg: number, maxKg: number): WeightRange | null {
  if (!Number.isFinite(minKg) || !Number.isFinite(maxKg)) {
    return null;
  }

  const low = Math.min(minKg, maxKg);
  const high = Math.max(minKg, maxKg);

  if (low < 0.000001 || high > 500) {
    return null;
  }

  return {
    minKg: low,
    maxKg: high,
    label: low === high ? formatKg(low) : `${formatKg(low)}–${formatKg(high)}`,
    evidence: '',
  };
}

/**
 * Deterministic weight extraction from listing titles/descriptions.
 * Handles "4800g", "4.8 kg", "2 lb 3 oz", "400–600g", "1kg+".
 * Dimensions (mm/cm/in) are deliberately ignored.
 */
export function extractWeight(text: string): WeightRange | null {
  if (!text) {
    return null;
  }

  const clean = text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');

  const compound = clean.match(
    /(\d+(?:[.,]\d+)?)\s*(?:lb|lbs|pound|pounds)\s*(\d+(?:[.,]\d+)?)\s*(?:oz|ounce|ounces)\b/i,
  );
  if (compound) {
    const pounds = toNumber(compound[1] as string);
    const ounces = toNumber(compound[2] as string);
    if (pounds !== null && ounces !== null) {
      const kg = pounds * UNIT_KG.lb! + ounces * UNIT_KG.oz!;
      const result = accept(kg, kg);
      if (result) {
        result.evidence = compound[0];
        return result;
      }
    }
  }

  const range = clean.match(
    new RegExp(
      `(\\d+(?:[.,]\\d+)?)\\s*${UNIT}?\\s*(?:-|–|—|to)\\s*(\\d+(?:[.,]\\d+)?)\\s*${UNIT}\\b`,
      'i',
    ),
  );
  if (range) {
    const first = toNumber(range[1] as string);
    const second = toNumber(range[3] as string);
    const firstUnit = range[2]?.toLowerCase();
    const secondUnit = range[4]?.toLowerCase();
    const unit1 = UNIT_KG[firstUnit ?? secondUnit ?? ''];
    const unit2 = UNIT_KG[secondUnit ?? firstUnit ?? ''];

    if (first !== null && second !== null && unit1 && unit2) {
      const result = accept(first * unit1, second * unit2);
      if (result) {
        result.evidence = range[0];
        return result;
      }
    }
  }

  const single = clean.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${UNIT}\\b`, 'i'));
  if (single) {
    const value = toNumber(single[1] as string);
    const unit = UNIT_KG[(single[2] as string).toLowerCase()];

    if (value !== null && unit) {
      const result = accept(value * unit, value * unit);
      if (result) {
        result.evidence = single[0];
        return result;
      }
    }
  }

  return null;
}

export function weightOverlaps(
  weight: { minKg: number | null; maxKg: number | null },
  minKg: number | null,
  maxKg: number | null,
): boolean {
  if (minKg === null && maxKg === null) {
    return true;
  }
  if (weight.minKg === null || weight.maxKg === null) {
    return false;
  }
  if (minKg !== null && weight.maxKg < minKg) {
    return false;
  }
  if (maxKg !== null && weight.minKg > maxKg) {
    return false;
  }
  return true;
}

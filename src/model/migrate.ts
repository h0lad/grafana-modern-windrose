import type { WindRoseOptions } from '../types';
import { DEFAULT_OPTIONS, OPTIONS_VERSION } from '../types';
import { normalizeOptions } from './options';

const OPERATO_INPUT_UNITS: Record<string, WindRoseOptions['inputUnit']> = {
  ms: 'm/s',
  kmh: 'km/h',
  mph: 'mph',
  kn: 'kn',
};

const PETALS_PER_QUARTER = [1, 2, 3, 4, 9];

export function migrateOptions(raw: unknown): WindRoseOptions {
  try {
    const source = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {};

    return { ...normalizeOptions(source).options, optionsVersion: OPTIONS_VERSION };
  } catch {
    return { ...DEFAULT_OPTIONS };
  }
}

function sectorsFromPetals(petalsPerQuarter: unknown): number | undefined {
  const petals = Number(petalsPerQuarter);

  return Number.isFinite(petals) && PETALS_PER_QUARTER.includes(petals) ? 4 * petals : undefined;
}

function mapEqualClasses(source: Record<string, unknown>, out: Partial<WindRoseOptions>): void {
  const count = Number(source.speedBucketsCount);
  const size = Number(source.speedBucketsSize);

  if (!Number.isFinite(size) || size <= 0) {
    return;
  }

  out.classMode = 'equal';
  out.classStep = size;

  if (Number.isFinite(count) && count >= 1) {
    out.classCount = Math.floor(count);
  }
}

function inputUnitFromOperato(unit: unknown): WindRoseOptions['inputUnit'] | undefined {
  return typeof unit === 'string' ? OPERATO_INPUT_UNITS[unit.toLowerCase()] : undefined;
}

export function mapOperatoOptions(prev: unknown): Partial<WindRoseOptions> {
  const out: Partial<WindRoseOptions> = {};
  try {
    if (!prev || typeof prev !== 'object') {
      return out;
    }

    const source = prev as Record<string, unknown>;
    const sectors = sectorsFromPetals(source.petalsPer90Deg);

    if (sectors !== undefined) {
      out.sectors = sectors;
    }

    mapEqualClasses(source, out);
    const inputUnit = inputUnitFromOperato(source.windSpeedUnit);

    if (inputUnit) {
      out.inputUnit = inputUnit;
    }
  } catch {
    return out;
  }

  return out;
}

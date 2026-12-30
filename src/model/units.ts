import type { DisplayUnit, SpeedUnit } from '../types';

export const MAX_PLAUSIBLE_SPEED_MS = 150;

const SMALL_SPEED_LIMIT = 10;

export const MS_PER_UNIT: Record<SpeedUnit, number> = {
  'm/s': 1,
  'km/h': 1 / 3.6,
  kn: 1852 / 3600,
  mph: 0.44704,
};

export const UNIT_LABEL: Record<SpeedUnit, string> = {
  'm/s': 'm/s',
  'km/h': 'km/h',
  kn: 'kn',
  mph: 'mph',
};

export const BEAUFORT_UPPER_MS = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];

const GRAFANA_UNIT_IDS: Record<string, SpeedUnit> = {
  velocityms: 'm/s',
  velocitykmh: 'km/h',
  velocitymph: 'mph',
  velocityknot: 'kn',
};

const SUFFIX_ALIASES: Record<string, SpeedUnit> = {
  'm/s': 'm/s',
  mps: 'm/s',
  'km/h': 'km/h',
  kmh: 'km/h',
  kph: 'km/h',
  'km/hr': 'km/h',
  kn: 'kn',
  kt: 'kn',
  kts: 'kn',
  knot: 'kn',
  knots: 'kn',
  mph: 'mph',
};

const SUFFIX_PATTERN = /^suffix:\s*(.+)$/;

export interface InputUnitResolution {
  unit: SpeedUnit;
  note?: string;
}

export function unitFromFieldUnit(unit: unknown): SpeedUnit | undefined {
  if (typeof unit !== 'string') {
    return undefined;
  }

  const normalized = unit.trim().toLowerCase();

  if (GRAFANA_UNIT_IDS[normalized]) {
    return GRAFANA_UNIT_IDS[normalized];
  }

  const suffixMatch = SUFFIX_PATTERN.exec(normalized);

  if (suffixMatch) {
    return SUFFIX_ALIASES[suffixMatch[1].trim()];
  }

  return undefined;
}

export function isVelocityUnitId(unit: unknown): boolean {
  return typeof unit === 'string' && unit.trim().toLowerCase().startsWith('velocity');
}

export function isCalm(speedMs: number, threshold: number): boolean {
  return speedMs === 0 || speedMs < threshold;
}

export function toMs(value: number, unit: SpeedUnit): number {
  return value * MS_PER_UNIT[unit];
}

export function fromMs(ms: number, unit: SpeedUnit): number {
  return unit === 'm/s' ? ms : ms / MS_PER_UNIT[unit];
}

export function msToBeaufort(ms: number): number {
  let beaufort = 0;

  while (beaufort < BEAUFORT_UPPER_MS.length && ms >= BEAUFORT_UPPER_MS[beaufort] - 1e-9) {
    beaufort += 1;
  }

  return beaufort;
}

export function resolveInputUnit(option: 'auto' | SpeedUnit | undefined, fieldUnit: unknown): InputUnitResolution {
  if (option && option !== 'auto' && option in MS_PER_UNIT) {
    return { unit: option };
  }

  const fieldSpeedUnit = unitFromFieldUnit(fieldUnit);

  if (fieldSpeedUnit) {
    return { unit: fieldSpeedUnit };
  }

  return {
    unit: 'm/s',
    note: 'The speed field has no unit, so the panel assumes m/s. Set the field unit or choose an input unit in the panel options.',
  };
}

function trimTrailingZeros(value: number, digits: number): string {
  return value
    .toFixed(digits)
    .replace(/\.0+$/, '')
    .replace(/(\.\d*?)0+$/, '$1');
}

export function formatNumber(value: number, digits = 1): string {
  if (!Number.isFinite(value)) {
    return '–';
  }

  return trimTrailingZeros(value, digits);
}

export function formatSpeed(ms: number, unit: DisplayUnit): string {
  if (!Number.isFinite(ms)) {
    return '–';
  }

  if (unit === 'bft') {
    return `Bft ${msToBeaufort(ms)}`;
  }

  const converted = fromMs(ms, unit);
  const decimals = unit === 'm/s' || Math.abs(converted) < SMALL_SPEED_LIMIT ? 1 : 0;

  return `${formatNumber(converted, decimals)} ${UNIT_LABEL[unit]}`;
}

export function formatCalmThreshold(ms: number, unit: DisplayUnit): string {
  if (unit === 'bft') {
    return 'Bft 0';
  }

  const converted = fromMs(ms, unit);
  let text: string;

  if (unit === 'm/s') {
    text = formatNumber(converted, 2);
  } else if (converted < SMALL_SPEED_LIMIT) {
    text = converted.toFixed(1);
  } else {
    text = converted.toFixed(0);
  }

  return `< ${text} ${UNIT_LABEL[unit]}`;
}

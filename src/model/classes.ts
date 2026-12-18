import type { DisplayUnit, SpeedUnit, WindRoseOptions } from '../types';
import { BEAUFORT_LIMITS } from './speedColors';
import { BEAUFORT_UPPER_MS, MS_PER_UNIT, UNIT_LABEL, formatNumber, fromMs } from './units';

export const MAX_CLASS_COUNT = 7;

const MIN_BEAUFORT_LOWER_BOUND_MS = 0.5;
const DEFAULT_CLASS_STEP = 2;
const DEFAULT_CLASS_COUNT = 6;
const MAX_REQUESTED_CLASS_COUNT = 1000;
const BOUND_EPSILON = 1e-9;
const BEAUFORT_LABEL_BOUNDS: Record<'km/h' | 'kn' | 'mph', number[]> = {
  'km/h': [12, 20, 29, 39, 50, 62, 75, 89, 103, 118],
  kn: [7, 11, 17, 22, 28, 34, 41, 48, 56, 64],
  mph: [8, 13, 19, 25, 32, 39, 47, 55, 64, 73],
};
const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

export interface SpeedClass {
  index: number;
  lowerMs: number;
  upperMs: number;
  bftText?: string;
  preciseBounds?: boolean;
}

export interface ClassSet {
  mode: 'beaufort' | 'custom' | 'equal';
  classes: SpeedClass[];
  warnings: string[];
  notes: string[];
}

export type ClassOptions = Pick<
  WindRoseOptions,
  'classMode' | 'customBreaks' | 'classStep' | 'classCount' | 'calmThreshold' | 'calmDisplay'
> &
  Partial<
    Pick<WindRoseOptions, 'extendBeaufort' | 'beaufortMax' | 'palette' | 'speedColors' | 'speedColorInterpolation'>
  >;
export type BreaksParse = { ok: true; breaks: number[] } | { ok: false; reason: string };

export function parseBreaks(input: unknown): BreaksParse {
  if (typeof input !== 'string' || input.trim() === '') {
    return { ok: false, reason: 'no breaks given' };
  }

  const breaks: number[] = [];

  for (const part of input.split(',').map((value) => value.trim())) {
    if (!NUMBER_PATTERN.test(part)) {
      return { ok: false, reason: `"${part}" is not a number` };
    }

    const value = Number(part);

    if (!Number.isFinite(value)) {
      return { ok: false, reason: `"${part}" is not a finite number` };
    }

    if (value < 0) {
      return { ok: false, reason: `"${part}" is negative` };
    }

    if (breaks.length > 0 && value <= breaks[breaks.length - 1]) {
      return { ok: false, reason: 'breaks must be strictly increasing' };
    }

    breaks.push(value);
  }

  return { ok: true, breaks };
}

function beaufortClasses(options: ClassOptions): SpeedClass[] {
  const firstLowerBound =
    options.calmDisplay === 'exclude' ? 0 : Math.max(MIN_BEAUFORT_LOWER_BOUND_MS, options.calmThreshold);
  const lastForce = options.extendBeaufort ? Math.min((options.beaufortMax ?? 12) + 1, 12) : 8;
  const lowerBounds = [firstLowerBound, ...BEAUFORT_UPPER_MS.slice(2, lastForce)];

  return lowerBounds.map((lowerMs, index) => {
    const isLast = index === lowerBounds.length - 1;
    const isOpenEnded = isLast && lastForce < 12;

    return {
      index,
      lowerMs,
      upperMs: isLast ? Infinity : lowerBounds[index + 1],
      bftText: index === 0 ? 'Bft 1–2' : `Bft ${index + 2}${isOpenEnded ? '+' : ''}`,
    };
  });
}

function classesFromLowerBounds(lowerBoundsInUnit: number[], unit: SpeedUnit): SpeedClass[] {
  const factor = MS_PER_UNIT[unit];

  return lowerBoundsInUnit.map((lower, index) => ({
    index,
    lowerMs: lower * factor,
    upperMs: index + 1 < lowerBoundsInUnit.length ? lowerBoundsInUnit[index + 1] * factor : Infinity,
  }));
}

function capClassCount(lowerBounds: number[], unit: SpeedUnit, notes: string[]): number[] {
  if (lowerBounds.length <= MAX_CLASS_COUNT) {
    return lowerBounds;
  }

  const mergedFrom = lowerBounds[MAX_CLASS_COUNT - 1];
  notes.push(
    `Only ${MAX_CLASS_COUNT} classes can be shown. Speeds from ${formatNumber(mergedFrom, 2)} ${UNIT_LABEL[unit]} upward are merged into one class.`
  );

  return lowerBounds.slice(0, MAX_CLASS_COUNT);
}

function customClasses(options: ClassOptions, displayUnit: SpeedUnit, warnings: string[], notes: string[]): ClassSet {
  const parsed = parseBreaks(options.customBreaks);

  if (!parsed.ok) {
    warnings.push(`The custom class breaks are not valid (${parsed.reason}); falling back to Beaufort classes.`);

    return { mode: 'beaufort', classes: beaufortClasses(options), warnings, notes };
  }

  const lowerBounds = parsed.breaks[0] === 0 ? parsed.breaks : [0, ...parsed.breaks];
  const capped = capClassCount(lowerBounds, displayUnit, notes);

  return { mode: 'custom', classes: classesFromLowerBounds(capped, displayUnit), warnings, notes };
}

function equalClasses(options: ClassOptions, displayUnit: SpeedUnit, warnings: string[], notes: string[]): ClassSet {
  let step = Number(options.classStep);

  if (!Number.isFinite(step) || step <= 0) {
    step = DEFAULT_CLASS_STEP;
    warnings.push(`Class width must be greater than 0; using ${DEFAULT_CLASS_STEP} instead.`);
  }

  let count = Math.floor(Number(options.classCount));

  if (!Number.isFinite(count) || count < 1) {
    count = DEFAULT_CLASS_COUNT;
    warnings.push(`Number of classes must be at least 1; using ${DEFAULT_CLASS_COUNT} instead.`);
  }

  const lowerBounds = Array.from(
    { length: Math.min(count, MAX_REQUESTED_CLASS_COUNT) },
    (_, index) => Math.round(index * step * 1e9) / 1e9
  );
  const capped = capClassCount(lowerBounds, displayUnit, notes);

  return { mode: 'equal', classes: classesFromLowerBounds(capped, displayUnit), warnings, notes };
}

function speedStopClassSet(options: ClassOptions, warnings: string[], notes: string[]): ClassSet | undefined {
  if (options.palette !== 'speedStops' || options.speedColorInterpolation === 'gradient' || !options.speedColors) {
    return undefined;
  }

  const threshold = options.calmThreshold;
  const stops = options.speedColors.filter((stop, index, all) => (all[index + 1]?.from ?? Infinity) > threshold);
  const classes = stops.map((stop, index) => {
    const lowerMs = Math.max(stop.from, threshold);
    const upperMs = stops[index + 1]?.from ?? Infinity;
    const force = BEAUFORT_LIMITS.findIndex((limit) => limit === stop.from);
    const exactForce = force >= 0 && upperMs === (BEAUFORT_LIMITS[force + 1] ?? Infinity);
    const label = exactForce ? `Bft ${force}` : undefined;

    return { index, lowerMs, upperMs, preciseBounds: true, bftText: label };
  });

  return { mode: 'custom', classes, warnings, notes };
}

export function buildClasses(options: ClassOptions, displayUnit: DisplayUnit): ClassSet {
  const warnings: string[] = [];
  const notes: string[] = [];
  const beaufortSet = (): ClassSet => ({
    mode: 'beaufort',
    classes: beaufortClasses(options),
    warnings,
    notes,
  });
  const speedStopSet = speedStopClassSet(options, warnings, notes);

  if (speedStopSet) {
    return speedStopSet;
  }

  if (options.classMode === 'beaufort' || displayUnit === 'bft') {
    if (options.classMode !== 'beaufort') {
      notes.push('The Beaufort display unit always uses Beaufort classes.');
    }

    return beaufortSet();
  }

  if (options.classMode === 'custom') {
    return customClasses(options, displayUnit, warnings, notes);
  }

  if (options.classMode === 'equal') {
    return equalClasses(options, displayUnit, warnings, notes);
  }

  warnings.push('The class mode is not recognized, so the panel uses Beaufort classes.');

  return beaufortSet();
}

export function classIndexOf(ms: number, classes: SpeedClass[]): number {
  let low = 0;
  let high = classes.length - 1;

  while (low < high) {
    const middle = (low + high + 1) >> 1;

    if (ms >= classes[middle].lowerMs - (classes[middle].preciseBounds ? 0 : BOUND_EPSILON)) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }

  return low;
}

interface LabelBounds {
  lower: string;
  upper?: string;
}

function beaufortBoundText(speedClass: SpeedClass, boundary: number, unit: 'km/h' | 'kn' | 'mph'): string {
  const table = BEAUFORT_LABEL_BOUNDS[unit];

  return boundary === 0 ? formatNumber(fromMs(speedClass.lowerMs, unit), 0) : String(table[boundary - 1]);
}

function labelBounds(speedClass: SpeedClass, unit: SpeedUnit): LabelBounds {
  if (speedClass.bftText && !speedClass.preciseBounds && unit !== 'm/s') {
    return {
      lower: beaufortBoundText(speedClass, speedClass.index, unit),
      upper: Number.isFinite(speedClass.upperMs)
        ? beaufortBoundText(speedClass, speedClass.index + 1, unit)
        : undefined,
    };
  }

  return {
    lower: formatNumber(fromMs(speedClass.lowerMs, unit), 2),
    upper: Number.isFinite(speedClass.upperMs) ? formatNumber(fromMs(speedClass.upperMs, unit), 2) : undefined,
  };
}

export function classRangeLabel(speedClass: SpeedClass, unit: SpeedUnit): string {
  const { lower, upper } = labelBounds(speedClass, unit);

  return upper === undefined ? `≥ ${lower} ${UNIT_LABEL[unit]}` : `${lower}–${upper} ${UNIT_LABEL[unit]}`;
}

export function classLabel(speedClass: SpeedClass, unit: DisplayUnit): string {
  if (unit === 'bft' && speedClass.bftText && !speedClass.preciseBounds) {
    return speedClass.bftText;
  }

  const range = classRangeLabel(speedClass, unit === 'bft' ? 'm/s' : unit);

  return speedClass.bftText ? `${range} · ${speedClass.bftText}` : range;
}

export function classCompactLabel(speedClass: SpeedClass, unit: DisplayUnit): string {
  if (speedClass.bftText) {
    return speedClass.bftText;
  }

  const rangeUnit: SpeedUnit = unit === 'bft' ? 'm/s' : unit;
  const { lower, upper } = labelBounds(speedClass, rangeUnit);

  return upper === undefined ? `≥ ${lower}` : `${lower}–${upper}`;
}

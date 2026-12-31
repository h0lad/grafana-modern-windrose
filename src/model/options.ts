import type { WindRoseOptions } from '../types';
import { ALLOWED_SECTORS, DEFAULT_OPTIONS, OPTIONS_VERSION } from '../types';
import { DEFAULT_SPEED_COLORS, validSpeedColors } from './speedColors';

const DIRECTION_CONVENTIONS = ['from', 'to'] as const;
const INPUT_UNITS = ['auto', 'm/s', 'km/h', 'kn', 'mph'] as const;
const DISPLAY_UNITS = ['auto', 'm/s', 'km/h', 'kn', 'mph', 'bft'] as const;
const CALM_DISPLAYS = ['center', 'exclude'] as const;
const CLASS_MODES = ['beaufort', 'custom', 'equal'] as const;
const WEIGHTINGS = ['samples', 'time'] as const;
const COMPASS_LABEL_LANGUAGES = ['en', 'de'] as const;
const LEGEND_PLACEMENTS = ['right', 'bottom', 'hidden'] as const;
const PALETTES = ['blue', 'fieldScheme', 'custom', 'speedStops'] as const;
const SPEED_COLOR_INTERPOLATIONS = ['steps', 'gradient'] as const;
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

const MIN_BEAUFORT_MAX = 8;
const MAX_BEAUFORT_MAX = 12;

export interface NormalizedOptions {
  options: WindRoseOptions;
  warnings: string[];
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((candidate) => candidate === value) ?? fallback;
}

function positiveNumber(value: unknown): number | undefined {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

  return typeof number === 'number' && Number.isFinite(number) && number > 0 ? number : undefined;
}

function stringOption(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function colorOption(value: unknown, fallback: string, name: string, warnings: string[]): string {
  if (typeof value === 'string' && HEX_COLOR_PATTERN.test(value)) {
    return value;
  }

  if (isPresent(value)) {
    warnings.push(`The ${name} color ${String(value)} is not a valid 6-digit hex color. Using ${fallback} instead.`);
  }

  return fallback;
}

function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}

function sectorsOption(value: unknown, warnings: string[]): number {
  if (value === undefined) {
    return DEFAULT_OPTIONS.sectors;
  }

  const sectors = Number(value);

  if (ALLOWED_SECTORS.some((allowed) => allowed === sectors)) {
    return sectors;
  }

  warnings.push(`The sector count ${String(value)} is not supported. Using ${DEFAULT_OPTIONS.sectors} instead.`);

  return DEFAULT_OPTIONS.sectors;
}

function calmThresholdOption(value: unknown, warnings: string[]): number {
  if (!isPresent(value)) {
    return DEFAULT_OPTIONS.calmThreshold;
  }

  const threshold = typeof value === 'number' ? value : Number(value);

  if (Number.isFinite(threshold) && threshold >= 0) {
    return threshold;
  }

  warnings.push(
    `The calm threshold ${String(value)} is not valid. Using ${DEFAULT_OPTIONS.calmThreshold} m/s instead.`
  );

  return DEFAULT_OPTIONS.calmThreshold;
}

function ringLabelAngleOption(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function radialMaxOption(value: unknown, warnings: string[]): number | undefined {
  const radialMax = positiveNumber(value);

  if (isPresent(value) && radialMax === undefined && Number(value) !== 0) {
    warnings.push(`The radial maximum ${String(value)} is not valid. Using auto instead.`);
  }

  return radialMax;
}

function classCountOption(value: unknown): number {
  return Math.floor(positiveNumber(value) ?? DEFAULT_OPTIONS.classCount) || DEFAULT_OPTIONS.classCount;
}

function speedColorsOption(value: unknown, warnings: string[]): WindRoseOptions['speedColors'] {
  const valid = validSpeedColors(value);

  if (isPresent(value) && !valid) {
    warnings.push('The speed color limits are not valid. Using the Beaufort wind-strength preset instead.');
  }

  return valid ? value : DEFAULT_SPEED_COLORS;
}

function beaufortMaxOption(value: unknown, warnings: string[]): number | undefined {
  const requested = positiveNumber(value);
  const valid =
    requested !== undefined &&
    Number.isInteger(requested) &&
    requested >= MIN_BEAUFORT_MAX &&
    requested <= MAX_BEAUFORT_MAX;

  if (valid) {
    return requested;
  }

  if (isPresent(value)) {
    warnings.push(
      'The maximum Beaufort class must be a whole number from 8 to 12. Using the full scale through Bft 12 instead.'
    );
  }

  return undefined;
}

export function normalizeOptions(raw: unknown): NormalizedOptions {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const defaults = DEFAULT_OPTIONS;
  const warnings: string[] = [];

  const sectors = sectorsOption(input.sectors, warnings);
  const calmThreshold = calmThresholdOption(input.calmThreshold, warnings);
  const radialMax = radialMaxOption(input.radialMax, warnings);
  const beaufortMax = beaufortMaxOption(input.beaufortMax, warnings);
  const paletteLow = colorOption(input.paletteLow, defaults.paletteLow, 'low speed', warnings);
  const paletteHigh = colorOption(input.paletteHigh, defaults.paletteHigh, 'high speed', warnings);
  const speedColors = speedColorsOption(input.speedColors, warnings);

  const options: WindRoseOptions = {
    optionsVersion: OPTIONS_VERSION,
    timeField: stringOption(input.timeField, defaults.timeField),
    gustDirectionField: stringOption(input.gustDirectionField, defaults.gustDirectionField),
    gustRose: input.gustRose === true,
    gustField: stringOption(input.gustField, defaults.gustField),
    speedField: stringOption(input.speedField, defaults.speedField),
    directionField: stringOption(input.directionField, defaults.directionField),
    directionConvention: pick(input.directionConvention, DIRECTION_CONVENTIONS, defaults.directionConvention),
    sectors,
    seriesMode: 'combine',
    inputUnit: pick(input.inputUnit, INPUT_UNITS, defaults.inputUnit),
    displayUnit: pick(input.displayUnit, DISPLAY_UNITS, defaults.displayUnit),
    calmThreshold,
    calmDisplay: pick(input.calmDisplay, CALM_DISPLAYS, defaults.calmDisplay),
    classMode: pick(input.classMode, CLASS_MODES, defaults.classMode),
    extendBeaufort: input.extendBeaufort === true,
    beaufortMax,
    customBreaks: stringOption(input.customBreaks, defaults.customBreaks),
    classStep: positiveNumber(input.classStep) ?? defaults.classStep,
    classCount: classCountOption(input.classCount),
    weighting: pick(input.weighting, WEIGHTINGS, defaults.weighting),
    maxGap: positiveNumber(input.maxGap),
    radialMode: pick(input.radialMode, ['linear', 'area'] as const, defaults.radialMode),
    showMeanDirection: input.showMeanDirection === true,
    radialMax,
    ringLabelAngle: ringLabelAngleOption(input.ringLabelAngle),
    compassLabels: pick(input.compassLabels, COMPASS_LABEL_LANGUAGES, defaults.compassLabels),
    legendPlacement: pick(input.legendPlacement, LEGEND_PLACEMENTS, defaults.legendPlacement),
    showNotes: input.showNotes === true,
    showStatistics: typeof input.showStatistics === 'boolean' ? input.showStatistics : defaults.showStatistics,
    palette: pick(input.palette, PALETTES, defaults.palette),
    speedColors,
    speedColorInterpolation: pick(input.speedColorInterpolation, SPEED_COLOR_INTERPOLATIONS, 'steps'),
    paletteLow,
    paletteHigh,
  };

  return { options, warnings };
}

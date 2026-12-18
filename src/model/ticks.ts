export interface RadialScale {
  max: number;
  step: number;
  rings: number[];
  fixed: boolean;
}

const MULTIPLIERS = [1, 2, 2.5, 5];
const MAX_RINGS = 5;

function clean(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

export function niceStep(max: number): number {
  for (let exponent = -4; exponent <= 3; exponent += 1) {
    for (const multiplier of MULTIPLIERS) {
      const step = clean(multiplier * Math.pow(10, exponent));

      if (Math.ceil(max / step - 1e-9) <= MAX_RINGS) {
        return step;
      }
    }
  }

  return 20;
}

function fixedScale(fixedMax: number): RadialScale {
  const max = Math.min(fixedMax, 100);
  const step = niceStep(max);
  const rings: number[] = [];

  for (let value = step; value <= max + 1e-9; value = clean(value + step)) {
    rings.push(value);
  }

  return { max, step, rings, fixed: true };
}

export function radialScale(maxPct: number, fixedMax?: number): RadialScale {
  if (typeof fixedMax === 'number' && Number.isFinite(fixedMax) && fixedMax > 0) {
    return fixedScale(fixedMax);
  }

  const maxValue = Number.isFinite(maxPct) && maxPct > 0 ? maxPct : 1;
  const step = niceStep(maxValue);
  const ringCount = Math.max(1, Math.ceil(maxValue / step - 1e-9));
  const rings = Array.from({ length: ringCount }, (_, index) => clean((index + 1) * step));

  return { max: rings[ringCount - 1], step, rings, fixed: false };
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) {
    return '–';
  }

  return String(Math.round(value * 10) / 10);
}

import { medianInterval } from './join';

const DEFAULT_MAX_GAP_MEDIAN_INTERVALS = 3;

export interface WeightResult {
  weights?: Float64Array[];
  note?: string;
}

function positiveNumber(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function timeWeights(time: Float64Array, maxGapMs?: number, end = Infinity): Float64Array {
  const sampleCount = time.length;
  const weights = new Float64Array(sampleCount);
  const median = medianInterval(time);

  if (median === undefined) {
    if (!Number.isFinite(end)) {
      weights.fill(1);
    }

    return weights;
  }

  const cap = positiveNumber(maxGapMs) ?? DEFAULT_MAX_GAP_MEDIAN_INTERVALS * median;
  const timedIndices: number[] = [];

  for (let index = 0; index < sampleCount; index += 1) {
    if (Number.isFinite(time[index])) {
      timedIndices.push(index);
    } else {
      weights[index] = Number.isFinite(end) ? 0 : median;
    }
  }

  timedIndices.sort((left, right) => time[left] - time[right] || left - right);
  let groupStart = 0;

  while (groupStart < timedIndices.length) {
    const groupTime = time[timedIndices[groupStart]];
    let groupEnd = groupStart;

    while (groupEnd + 1 < timedIndices.length && time[timedIndices[groupEnd + 1]] === groupTime) {
      groupEnd += 1;
    }

    const groupSize = groupEnd - groupStart + 1;
    const nextIndex = timedIndices[groupEnd + 1];
    const interval = groupEnd + 1 < timedIndices.length ? time[nextIndex] - groupTime : median;
    const duration = Math.min(interval, cap, Math.max(0, end - groupTime)) / groupSize;

    for (let position = groupStart; position <= groupEnd; position += 1) {
      weights[timedIndices[position]] = duration;
    }

    groupStart = groupEnd + 1;
  }

  return weights;
}

export function computeWeights(
  times: Array<Float64Array | undefined>,
  weighting: 'samples' | 'time',
  maxGapSeconds?: number,
  end?: number
): WeightResult {
  if (weighting !== 'time') {
    return {};
  }

  if (times.length === 0 || times.some((time) => !time)) {
    return { note: 'Time weighting needs a time field, so the panel falls back to sample counts.' };
  }

  const maxGap = positiveNumber(maxGapSeconds);
  const maxGapMs = maxGap === undefined ? undefined : maxGap * 1000;

  return { weights: times.map((time) => timeWeights(time!, maxGapMs, end)) };
}

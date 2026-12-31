import type { WindRoseOptions } from '../types';
import { applyConvention, sectorCenter, sectorIndex } from './direction';
import type { Series } from './extract';
import { isCalm, MAX_PLAUSIBLE_SPEED_MS } from './units';
import { computeWeights } from './weighting';

export const RECENT_WINDOW_MS = 10 * 60 * 1000;
export const RECENT_SECTORS = 16;

export interface ObservationRange {
  from: number;
  to: number;
}

export interface WindObservation {
  speedMs: number;
  direction: number;
}

export interface RecentWind {
  from: number;
  to: number;
  observedAt?: number;
  meanMs: number;
  direction?: number;
  state: 'prevailing' | 'calm' | 'tied' | 'no-direction' | 'insufficient';
}

export interface WindStatistics {
  minimum?: WindObservation;
  maximum?: WindObservation;
  recent?: RecentWind;
  recentIsSelectedRange: boolean;
}

type RecentOptions = Pick<WindRoseOptions, 'calmThreshold' | 'directionConvention' | 'weighting' | 'maxGap'>;

export function selectTimeRange(series: Series[], range?: ObservationRange): Series[] {
  if (!range) {
    return series;
  }

  return series.map((entry) => {
    const time = entry.time;

    if (!time) {
      return entry;
    }

    const selected: number[] = [];

    for (let index = 0; index < time.length; index += 1) {
      if (time[index] >= range.from && time[index] <= range.to) {
        selected.push(index);
      }
    }

    const select = (values: Float64Array) => Float64Array.from(selected, (index) => values[index]);

    return {
      ...entry,
      time: select(time),
      speedMs: select(entry.speedMs),
      ...(entry.gustMs ? { gustMs: select(entry.gustMs) } : {}),
      dir: select(entry.dir),
    };
  });
}

function isValidSpeed(speed: number): boolean {
  return speed >= 0 && speed <= MAX_PLAUSIBLE_SPEED_MS;
}

function recentWind(series: Series[], options: RecentOptions, range: ObservationRange): RecentWind {
  const timedSeries = selectTimeRange(
    series.filter((entry) => entry.time),
    range
  );
  const weights = computeWeights(
    timedSeries.map((entry) => entry.time),
    options.weighting,
    options.maxGap,
    range.to
  ).weights;
  const sectorWeights = new Float64Array(RECENT_SECTORS);
  let speedSum = 0;
  let speedWeight = 0;
  let observedAt = -Infinity;
  let firstTime = Infinity;

  for (const [seriesIndex, entry] of timedSeries.entries()) {
    for (let sample = 0; sample < entry.speedMs.length; sample += 1) {
      const speed = entry.speedMs[sample];

      if (!isValidSpeed(speed)) {
        continue;
      }

      const timestamp = entry.time![sample];
      const weight = weights?.[seriesIndex][sample] ?? 1;
      observedAt = Math.max(observedAt, timestamp);
      firstTime = Math.min(firstTime, timestamp);
      speedSum += speed * weight;
      speedWeight += weight;
      const direction = entry.dir[sample];

      if (!isCalm(speed, options.calmThreshold) && Number.isFinite(direction)) {
        const sector = sectorIndex(applyConvention(direction, options.directionConvention), RECENT_SECTORS);
        sectorWeights[sector] += weight;
      }
    }
  }

  const meanMs = speedWeight > 0 ? speedSum / speedWeight : NaN;
  const base = {
    ...range,
    observedAt: Number.isFinite(observedAt) ? observedAt : undefined,
    meanMs,
  };

  if (!(observedAt > firstTime)) {
    return { ...base, state: 'insufficient' };
  }

  if (isCalm(meanMs, options.calmThreshold)) {
    return { ...base, state: 'calm' };
  }

  const maximumWeight = Math.max(...sectorWeights);

  if (maximumWeight === 0) {
    return { ...base, state: 'no-direction' };
  }

  const winners = Array.from(sectorWeights.keys()).filter((index) => sectorWeights[index] === maximumWeight);

  if (winners.length !== 1) {
    return { ...base, state: 'tied' };
  }

  return {
    ...base,
    state: 'prevailing',
    direction: sectorCenter(winners[0], RECENT_SECTORS),
  };
}

export function windStatistics(series: Series[], options: RecentOptions, range?: ObservationRange): WindStatistics {
  let minimum: WindObservation | undefined;
  let maximum: WindObservation | undefined;
  let latestTime = -Infinity;

  for (const entry of series) {
    for (let sample = 0; sample < entry.speedMs.length; sample += 1) {
      const speedMs = entry.speedMs[sample];
      const time = entry.time?.[sample];

      if (time !== undefined && Number.isFinite(time)) {
        latestTime = Math.max(latestTime, time);
      }

      if (!isValidSpeed(speedMs)) {
        continue;
      }

      const direction = applyConvention(entry.dir[sample], options.directionConvention);

      if (!minimum || speedMs < minimum.speedMs) {
        minimum = { speedMs, direction };
      }

      if (!maximum || speedMs > maximum.speedMs) {
        maximum = { speedMs, direction };
      }
    }
  }

  const end = range?.to ?? latestTime;
  const recentIsSelectedRange = range !== undefined && range.to - range.from <= RECENT_WINDOW_MS;
  const hasUntimedSeries = series.some((entry) => !entry.time && entry.speedMs.length > 0);
  const recentRange =
    Number.isFinite(end) && !hasUntimedSeries && !recentIsSelectedRange
      ? { from: Math.max(range?.from ?? -Infinity, end - RECENT_WINDOW_MS), to: end }
      : undefined;
  const recent = recentRange ? recentWind(series, options, recentRange) : undefined;

  return { minimum, maximum, recent, recentIsSelectedRange };
}

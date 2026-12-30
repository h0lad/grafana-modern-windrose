import type { CalmDisplay, DirectionConvention } from '../types';
import type { SpeedClass } from './classes';
import { classIndexOf } from './classes';
import { applyConvention, sectorIndex } from './direction';
import type { Series } from './extract';
import { isCalm, MAX_PLAUSIBLE_SPEED_MS } from './units';

export interface BinParams {
  sectors: number;
  convention: DirectionConvention;
  calmThreshold: number;
  calmDisplay: CalmDisplay;
  classes: SpeedClass[];
}

export interface BinCounts {
  rows: number;
  valid: number;
  calm: number;
  sectored: number;
  missingDirection: number;
  invalidSpeed: number;
}

export interface BinResult {
  sectors: number;
  classes: SpeedClass[];
  matrix: Float64Array;
  sectorTotals: Float64Array;
  calmWeight: number;
  sectoredWeight: number;
  denominator: number;
  calmDisplay: CalmDisplay;
  counts: BinCounts;
  speedSum: number;
  speedWeight: number;
  maxSpeedMs: number;
}

function emptyCounts(): BinCounts {
  return { rows: 0, valid: 0, calm: 0, sectored: 0, missingDirection: 0, invalidSpeed: 0 };
}

function isValidSpeed(speed: number): boolean {
  return speed >= 0 && speed <= MAX_PLAUSIBLE_SPEED_MS;
}

function sectorTotalsOf(matrix: Float64Array, sectorCount: number, classCount: number): Float64Array {
  const totals = new Float64Array(sectorCount);

  for (let sector = 0; sector < sectorCount; sector += 1) {
    let total = 0;

    for (let classIndex = 0; classIndex < classCount; classIndex += 1) {
      total += matrix[sector * classCount + classIndex];
    }

    totals[sector] = total;
  }

  return totals;
}

export function bin(series: Series[], weights: Float64Array[] | undefined, params: BinParams): BinResult {
  const sectorCount = params.sectors;
  const classes = params.classes;
  const classCount = classes.length;
  const classStride = Math.max(classCount, 1);
  const matrix = new Float64Array(sectorCount * classStride);
  const counts = emptyCounts();
  let calmWeight = 0;
  let sectoredWeight = 0;
  let speedSum = 0;
  let speedWeight = 0;
  let maxSpeedMs = NaN;

  for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex += 1) {
    const sampleSeries = series[seriesIndex];
    const seriesWeights = weights?.[seriesIndex];
    const sampleCount = Math.min(sampleSeries.speedMs.length, sampleSeries.dir.length);
    counts.rows += sampleCount;

    for (let sample = 0; sample < sampleCount; sample += 1) {
      const speed = sampleSeries.speedMs[sample];

      if (!isValidSpeed(speed)) {
        counts.invalidSpeed += 1;
        continue;
      }

      const weight = seriesWeights ? seriesWeights[sample] : 1;
      counts.valid += 1;
      speedSum += speed * weight;
      speedWeight += weight;

      if (Number.isNaN(maxSpeedMs) || speed > maxSpeedMs) {
        maxSpeedMs = speed;
      }

      if (isCalm(speed, params.calmThreshold)) {
        counts.calm += 1;
        calmWeight += weight;
        continue;
      }

      const direction = sampleSeries.dir[sample];

      if (!Number.isFinite(direction)) {
        counts.missingDirection += 1;
        continue;
      }

      counts.sectored += 1;
      sectoredWeight += weight;
      const sector = sectorIndex(applyConvention(direction, params.convention), sectorCount);
      matrix[sector * classStride + classIndexOf(speed, classes)] += weight;
    }
  }

  const sectorTotals = sectorTotalsOf(matrix, sectorCount, classCount);

  return {
    sectors: sectorCount,
    classes,
    matrix,
    sectorTotals,
    calmWeight,
    sectoredWeight,
    denominator: params.calmDisplay === 'exclude' ? sectoredWeight : calmWeight + sectoredWeight,
    calmDisplay: params.calmDisplay,
    counts,
    speedSum,
    speedWeight,
    maxSpeedMs,
  };
}

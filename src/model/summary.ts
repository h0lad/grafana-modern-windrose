import type { BinResult } from './bin';

export interface Summary {
  rows: number;
  valid: number;
  calm: number;
  sectored: number;
  missingDirection: number;
  invalidSpeed: number;
  calmPct: number;
  meanMs: number;
  maxMs: number;
  prevailing?: { indices: number[]; pct: number };
}

function prevailingSectors(sectorTotals: Float64Array): { indices: number[]; weight: number } {
  let weight = 0;
  let indices: number[] = [];

  for (let sector = 0; sector < sectorTotals.length; sector += 1) {
    const total = sectorTotals[sector];

    if (total > weight) {
      weight = total;
      indices = [sector];
    } else if (total === weight && weight > 0) {
      indices.push(sector);
    }
  }

  return { indices, weight };
}

export function summarize(bins: BinResult): Summary {
  const totalWeight = bins.calmWeight + bins.sectoredWeight;
  const prevailing = prevailingSectors(bins.sectorTotals);

  return {
    ...bins.counts,
    calmPct: totalWeight > 0 ? (bins.calmWeight / totalWeight) * 100 : 0,
    meanMs: bins.speedWeight > 0 ? bins.speedSum / bins.speedWeight : NaN,
    maxMs: bins.maxSpeedMs,
    prevailing:
      prevailing.indices.length > 0
        ? { indices: prevailing.indices, pct: (prevailing.weight / bins.denominator) * 100 }
        : undefined,
  };
}

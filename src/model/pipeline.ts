import type { DataFrame } from '@grafana/data';
import type { DisplayUnit, SpeedUnit, WindRoseOptions } from '../types';
import type { BinResult } from './bin';
import { bin } from './bin';
import type { ClassSet } from './classes';
import { buildClasses } from './classes';
import type { DisplayNameFn, Extraction } from './extract';
import { extractSeries } from './extract';
import type { ObservationRange, WindStatistics } from './observations';
import { selectTimeRange, windStatistics } from './observations';
import { normalizeOptions } from './options';
import type { WindProfile } from './profile';
import { windProfile } from './profile';
import type { Summary } from './summary';
import { summarize } from './summary';
import type { RadialScale } from './ticks';
import { formatPercent, radialScale } from './ticks';
import { computeWeights } from './weighting';

export interface Analysis {
  status: 'ok' | 'no-data' | 'no-fields' | 'error';
  message?: string;
  options: WindRoseOptions;
  extraction?: Extraction;
  classSet?: ClassSet;
  bin?: BinResult;
  summary?: Summary;
  profile?: WindProfile;
  statistics?: WindStatistics;
  displayUnit: DisplayUnit;
  matrixPct: Float64Array;
  sectorPct: Float64Array;
  calmPct: number;
  scale: RadialScale;
  weighting: 'samples' | 'time';
  notes: string[];
  warnings: string[];
}

function emptyAnalysis(options: WindRoseOptions): Analysis {
  return {
    status: 'no-data',
    options,
    displayUnit: 'm/s',
    matrixPct: new Float64Array(0),
    sectorPct: new Float64Array(options.sectors),
    calmPct: 0,
    scale: radialScale(0, options.radialMax),
    weighting: 'samples',
    notes: [],
    warnings: [],
  };
}

function percentagesOf(values: Float64Array, denominator: number): Float64Array {
  const percentages = new Float64Array(values.length);

  if (denominator <= 0) {
    return percentages;
  }

  for (let index = 0; index < values.length; index += 1) {
    percentages[index] = (values[index] / denominator) * 100;
  }

  return percentages;
}

function resolveDisplayUnit(options: WindRoseOptions, inputUnit: SpeedUnit): DisplayUnit {
  return options.displayUnit === 'auto' ? inputUnit : options.displayUnit;
}

function applyExtraction(analysis: Analysis, extraction: Extraction, warnings: string[]): boolean {
  analysis.extraction = extraction;
  analysis.status = extraction.status;
  analysis.message = extraction.message;
  analysis.warnings.push(...warnings);

  if (extraction.status !== 'ok') {
    return false;
  }

  analysis.notes.push(...extraction.notes);
  analysis.warnings.push(...extraction.warnings);

  return true;
}

function applyStatistics(analysis: Analysis, options: WindRoseOptions, range?: ObservationRange): void {
  analysis.statistics = windStatistics(analysis.extraction!.series, options, range);
}

function applyClasses(analysis: Analysis, options: WindRoseOptions, displayUnit: DisplayUnit): ClassSet {
  const classSet = buildClasses(options, displayUnit);
  analysis.classSet = classSet;
  analysis.warnings.push(...classSet.warnings);
  analysis.notes.push(...classSet.notes);

  return classSet;
}

function applyWeights(
  analysis: Analysis,
  options: WindRoseOptions,
  series: Extraction['series'],
  end?: number
): Float64Array[] | undefined {
  const weighting = computeWeights(
    series.map((entry) => entry.time),
    options.weighting,
    options.maxGap,
    end
  );

  if (weighting.note) {
    analysis.notes.push(weighting.note);
  }

  analysis.weighting = weighting.weights ? 'time' : 'samples';

  if (weighting.weights) {
    analysis.notes.push('Frequencies are weighted by the time that each sample represents.');
  }

  return weighting.weights;
}

function applyBins(
  analysis: Analysis,
  options: WindRoseOptions,
  classes: ClassSet['classes'],
  weights: Float64Array[] | undefined
): void {
  const bins = bin(analysis.extraction!.series, weights, {
    sectors: options.sectors,
    convention: options.directionConvention,
    calmThreshold: options.calmThreshold,
    calmDisplay: options.calmDisplay,
    classes,
  });
  analysis.bin = bins;
  analysis.summary = summarize(bins);
  const denominator = bins.denominator;
  analysis.matrixPct = percentagesOf(bins.matrix, denominator);
  analysis.sectorPct = percentagesOf(bins.sectorTotals, denominator);
  analysis.calmPct = denominator > 0 && options.calmDisplay === 'center' ? (bins.calmWeight / denominator) * 100 : 0;
  const maxSector = analysis.sectorPct.reduce((maximum, value) => Math.max(maximum, value), 0);
  analysis.scale = radialScale(maxSector, options.radialMax);

  if (analysis.scale.fixed && maxSector > analysis.scale.max) {
    analysis.warnings.push(
      `Some sectors exceed the radial maximum of ${formatPercent(analysis.scale.max)} %, so the panel clips them.`
    );
  }

  const totalWeight = bins.calmWeight + bins.sectoredWeight;

  if (options.calmDisplay === 'exclude' && bins.counts.calm > 0 && totalWeight > 0) {
    analysis.notes.push(
      `Calm samples make up ${formatPercent((bins.calmWeight / totalWeight) * 100)} % of the data and are excluded from the percentages.`
    );
  }
}

export function analyze(
  frames: DataFrame[] | undefined,
  rawOptions: unknown,
  displayNameFn?: DisplayNameFn,
  range?: ObservationRange
): Analysis {
  const normalized = normalizeOptions(rawOptions);
  const options = normalized.options;
  if (options.gustRose) {
    Object.assign(options, {
      weighting: 'samples',
      calmDisplay: 'exclude',
      calmThreshold: 0,
      showStatistics: false,
      showMeanDirection: false,
    });
    if (options.displayUnit === 'bft') {
      options.displayUnit = 'm/s';
    }
  }
  const analysis = emptyAnalysis(options);
  try {
    const extraction = extractSeries(frames, options, displayNameFn);

    if (!applyExtraction(analysis, extraction, normalized.warnings)) {
      return analysis;
    }

    extraction.series = selectTimeRange(extraction.series, range);
    if (!options.gustRose) {
      applyStatistics(analysis, options, range);
    }
    const displayUnit = resolveDisplayUnit(options, extraction.inputUnit);
    analysis.displayUnit = displayUnit;
    if (options.gustRose && options.classMode === 'beaufort') {
      options.classMode = 'equal';
      options.classStep = ({ 'm/s': 3, 'km/h': 10, kn: 6, mph: 7 } as Record<string, number>)[displayUnit];
    }
    const classSet = applyClasses(analysis, options, displayUnit);
    const weights = applyWeights(analysis, options, extraction.series, range?.to);
    analysis.profile = windProfile(extraction.series, options, weights, range);
    applyBins(analysis, options, classSet.classes, weights);
    analysis.notes = [...new Set(analysis.notes)];
    analysis.warnings = [...new Set(analysis.warnings)];

    return analysis;
  } catch (error) {
    analysis.status = 'error';
    analysis.message = `Unexpected error: ${error instanceof Error ? error.message : String(error)}`;

    return analysis;
  }
}

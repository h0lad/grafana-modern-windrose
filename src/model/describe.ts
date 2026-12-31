import type { CompassLabels } from '../types';
import { classCompactLabel, classLabel, classRangeLabel } from './classes';
import { compassName, sectorIndex, sectorName, sectorRangeLabel } from './direction';
import type { RecentWind, WindObservation } from './observations';
import { RECENT_SECTORS } from './observations';
import type { Analysis } from './pipeline';
import { countLabel } from './plural';
import { formatPercent } from './ticks';
import { formatCalmThreshold, formatNumber, formatSpeed } from './units';

export const NO_VALID_SAMPLES_MESSAGE = 'No valid wind samples';
export const NO_DIRECTION_SAMPLES_MESSAGE = 'No samples with a usable direction';

export interface SectorClassInfo {
  label: string;
  pct: number;
}

export interface SectorInfo {
  index: number;
  name: string;
  range: string;
  classes: SectorClassInfo[];
  totalPct: number;
  ariaLabel: string;
}

export interface LegendMetric {
  label: string;
  value: string;
  detail?: string;
}

export interface LegendRow {
  index: number;
  full: string;
  compact: string;
  share: string;
  percentage: number;
  populated: boolean;
  range?: string;
  beaufort?: string;
}

export interface LegendCalm {
  full: string;
  compact: string;
  share: string;
}

export interface LegendContent {
  rows: LegendRow[];
  calm?: LegendCalm;
  summary: LegendMetric[];
  statistics: LegendMetric[];
  compactSummary: string;
  notes: string[];
  unit: string;
}

function directionConventionWord(analysis: Analysis): string {
  return analysis.options.directionConvention === 'from' ? 'from' : 'towards';
}

function sectorLabel(analysis: Analysis, index: number, labels: CompassLabels): string {
  return sectorName(index, analysis.options.sectors, labels);
}

export function describeSector(analysis: Analysis, index: number, labels: CompassLabels): SectorInfo {
  const classes = analysis.bin?.classes ?? [];
  const classCount = classes.length;
  const sectorCount = analysis.options.sectors;
  const classInfos: SectorClassInfo[] = classes.map((speedClass, classIndex) => ({
    label: classLabel(speedClass, analysis.displayUnit),
    pct: analysis.matrixPct[index * classCount + classIndex],
  }));
  const name = sectorName(index, sectorCount, labels);
  const total = analysis.sectorPct[index];
  const classParts = classInfos
    .filter((classInfo) => classInfo.pct > 0)
    .map((classInfo) => `${classInfo.label}: ${formatPercent(classInfo.pct)} %`);

  return {
    index,
    name,
    range: sectorRangeLabel(index, sectorCount),
    classes: classInfos,
    totalPct: total,
    ariaLabel: `${name}: ${formatPercent(total)} %${classParts.length ? '; ' + classParts.join('; ') : ''}`,
  };
}

function metricText(metric: LegendMetric): string {
  const prefix = metric.label ? `${metric.label}: ` : '';
  const detail = metric.detail ? ` · ${metric.detail}` : '';

  return `${prefix}${metric.value}${detail}`;
}

function summaryMetrics(analysis: Analysis, labels: CompassLabels): LegendMetric[] {
  const summary = analysis.summary;

  if (!summary) {
    return [];
  }

  const metrics: LegendMetric[] = [];

  if (Number.isFinite(summary.meanMs)) {
    metrics.push({ label: 'Mean', value: formatSpeed(summary.meanMs, analysis.displayUnit) });
  }

  if (summary.prevailing) {
    const names = summary.prevailing.indices.map((index) => sectorLabel(analysis, index, labels));
    const each = names.length > 1 ? ' each' : '';
    metrics.push({
      label: 'Prevailing',
      value: `${names.join(' / ')} (${formatPercent(summary.prevailing.pct)} %${each})`,
    });
  }

  if (summary.missingDirection > 0) {
    metrics.push({
      label: '',
      value: `${countLabel(summary.missingDirection, 'sample')} with no usable direction excluded`,
    });
  }

  if (summary.invalidSpeed > 0) {
    metrics.push({
      label: '',
      value: `${countLabel(summary.invalidSpeed, 'sample')} with invalid speed excluded`,
    });
  }

  return metrics;
}

function observationMetric(
  label: string,
  observation: WindObservation,
  analysis: Analysis,
  labels: CompassLabels
): LegendMetric {
  const value = formatSpeed(observation.speedMs, analysis.displayUnit);

  if (observation.speedMs === 0) {
    return { label, value, detail: 'Calm (zero speed)' };
  }

  if (observation.speedMs < analysis.options.calmThreshold) {
    const threshold = formatCalmThreshold(analysis.options.calmThreshold, analysis.displayUnit);

    return { label, value, detail: `Below calm threshold (${threshold})` };
  }

  if (!Number.isFinite(observation.direction)) {
    return { label, value, detail: 'No usable direction measurement' };
  }

  const convention = directionConventionWord(analysis);
  const compass = compassName(sectorIndex(observation.direction, RECENT_SECTORS), labels);

  return { label, value, detail: `${convention} ${compass} (${formatNumber(observation.direction, 0)}°)` };
}

function recentDirectionDetail(recent: RecentWind, analysis: Analysis, labels: CompassLabels): string {
  if (recent.state === 'prevailing') {
    const convention = directionConventionWord(analysis);
    const compass = compassName(sectorIndex(recent.direction!, RECENT_SECTORS), labels);

    return `Most frequent ${convention} ${compass} (22.5° sectors)`;
  }

  if (recent.state === 'calm') {
    if (recent.meanMs === 0) {
      return 'Calm (zero mean speed)';
    }

    const threshold = formatCalmThreshold(analysis.options.calmThreshold, analysis.displayUnit);

    return `Mean below calm threshold (${threshold})`;
  }

  if (recent.state === 'tied') {
    return 'Several directions share the highest frequency (22.5° sectors)';
  }

  return 'No usable direction measurements';
}

function recentMetric(recent: RecentWind | undefined, analysis: Analysis, labels: CompassLabels): LegendMetric {
  const label = 'Last 10 min';

  if (!recent) {
    return { label, value: '—', detail: 'Source data has no timestamps' };
  }

  if (recent.state === 'insufficient') {
    return { label, value: '—', detail: 'Fewer than two distinct observation times' };
  }

  return {
    label,
    value: formatSpeed(recent.meanMs, analysis.displayUnit),
    detail: recentDirectionDetail(recent, analysis, labels),
  };
}

function statisticMetrics(analysis: Analysis, labels: CompassLabels): LegendMetric[] {
  const statistics = analysis.statistics;

  if (!statistics) {
    return [];
  }

  const metrics: LegendMetric[] = [];

  const profile = analysis.profile;
  if (analysis.options.showMeanDirection && profile?.concentration !== undefined) {
    const mean = profile.meanDirection === undefined ? '–' : (Math.round(profile.meanDirection) % 360) + '°';
    metrics.push({
      label: 'Circular mean',
      value: mean + ' · R ' + profile.concentration.toFixed(2),
      detail:
        profile.deviation === undefined
          ? 'No resultant direction'
          : 'Circular standard deviation ' + profile.deviation.toFixed(1) + '°',
    });
  }
  if (statistics.minimum) {
    metrics.push(observationMetric('Min', statistics.minimum, analysis, labels));
  }

  if (statistics.maximum) {
    metrics.push(observationMetric('Max', statistics.maximum, analysis, labels));
  }

  if (statistics.recentIsSelectedRange) {
    return metrics;
  }

  metrics.push(recentMetric(statistics.recent, analysis, labels));

  return metrics;
}

export function summaryLines(analysis: Analysis, labels: CompassLabels): string[] {
  return summaryMetrics(analysis, labels).map(metricText);
}

export function statisticLines(analysis: Analysis, labels: CompassLabels): string[] {
  return statisticMetrics(analysis, labels).map(metricText);
}

export function ariaSummary(analysis: Analysis, labels: CompassLabels): string {
  if (analysis.options.gustRose) {
    return 'Gust rose, percentage of directed reports. ' + analysis.summary!.sectored + ' included.';
  }
  const lines = [...summaryLines(analysis, labels), ...statisticLines(analysis, labels)];
  const direction =
    analysis.options.directionConvention === 'to'
      ? 'direction the wind blows towards'
      : 'direction the wind comes from';

  return `Wind rose, ${analysis.options.sectors} sectors, showing the ${direction}. ${lines.join('. ')}`;
}

export function emptyMessage(analysis: Analysis): string | undefined {
  if ((analysis.bin?.denominator ?? 0) > 0) {
    return undefined;
  }

  if (analysis.weighting === 'time' && analysis.profile?.usable && !analysis.bin?.speedWeight) {
    return 'No time support';
  }
  return (analysis.bin?.counts.valid ?? 0) === 0 ? NO_VALID_SAMPLES_MESSAGE : NO_DIRECTION_SAMPLES_MESSAGE;
}

function compactSummary(analysis: Analysis, labels: CompassLabels): string {
  const summary = analysis.summary;

  if (!summary) {
    return '';
  }

  const parts: string[] = [];

  if (Number.isFinite(summary.meanMs)) {
    parts.push(`mean ${formatSpeed(summary.meanMs, analysis.displayUnit)}`);
  }

  if (summary.prevailing) {
    const names = summary.prevailing.indices.map((index) => sectorLabel(analysis, index, labels));
    const each = names.length > 1 ? ' each' : '';
    parts.push(`${names.join(' / ')} ${formatPercent(summary.prevailing.pct)} %${each}`);
  }

  const excluded = summary.missingDirection + summary.invalidSpeed;

  if (excluded > 0) {
    parts.push(`${excluded} excluded`);
  }

  return parts.join(' · ');
}

function legendRow(analysis: Analysis, speedClassIndex: number, share: number): LegendRow {
  const speedClass = analysis.bin!.classes[speedClassIndex];
  const range =
    speedClass.preciseBounds || (speedClass.bftText && analysis.displayUnit !== 'bft')
      ? classRangeLabel(speedClass, analysis.displayUnit === 'bft' ? 'm/s' : analysis.displayUnit)
      : undefined;

  return {
    index: speedClass.index,
    full: classLabel(speedClass, analysis.displayUnit),
    compact: classCompactLabel(speedClass, analysis.displayUnit),
    range,
    beaufort: speedClass.bftText,
    share: `${formatPercent(share)} %`,
    percentage: share,
    populated: share > 0,
  };
}

function legendRows(analysis: Analysis, denominator: number): LegendRow[] {
  const classes = analysis.bin?.classes ?? [];
  const classCount = classes.length;

  return classes.map((_, classIndex) => {
    let total = 0;

    for (let sector = 0; sector < analysis.options.sectors; sector += 1) {
      total += analysis.matrixPct[sector * classCount + classIndex];
    }

    const share = denominator > 0 ? total : 0;

    return legendRow(analysis, classIndex, share);
  });
}

function legendCalm(analysis: Analysis): LegendCalm | undefined {
  if (analysis.options.calmDisplay !== 'center') {
    return undefined;
  }

  const threshold = formatCalmThreshold(analysis.options.calmThreshold, analysis.displayUnit);

  return {
    full: `Calm (${threshold})`,
    compact: 'Calm',
    share: `${formatPercent(analysis.calmPct)} %`,
  };
}

export function legendContent(analysis: Analysis): LegendContent {
  const denominator = analysis.bin?.denominator ?? 0;
  const labels = analysis.options.compassLabels;

  return {
    rows: legendRows(analysis, denominator),
    calm: legendCalm(analysis),
    summary: analysis.options.showStatistics ? summaryMetrics(analysis, labels) : [],
    statistics: analysis.options.showStatistics ? statisticMetrics(analysis, labels) : [],
    compactSummary: analysis.options.showStatistics ? compactSummary(analysis, labels) : '',
    notes: analysis.options.showNotes ? [...analysis.warnings, ...analysis.notes] : [],
    unit: analysis.displayUnit === 'bft' ? 'm/s' : analysis.displayUnit,
  };
}

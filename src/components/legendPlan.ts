import type { LegendContent, LegendMetric } from '../model/describe';

export const LEGEND_PADDING_X = 8;
export const LEGEND_PADDING_Y = 4;
export const LEGEND_SWATCH_SIZE = 12;
export const LEGEND_CELL_GAP = 8;
export const LEGEND_FOOTER_OVERHEAD = 24;
export const LEGEND_HEADER_GAP = 6;
export const LEGEND_BEAUFORT_WIDTH_EM = 5.5;
export const LEGEND_RANGE_WIDTH_EM = 8;
export const LEGEND_SHARE_WIDTH_EM = 3.5;
export const METRIC_LABEL_WIDTH_EM = 7;
export const METRIC_COLUMN_GAP = 8;
export const METRIC_GROUP_GAP = 4;

const CHAR_WIDTH_RATIO = 0.6;
const LINE_HEIGHT_RATIO = 1.4;
const ROW_PADDING = 4;
const WIDEST_SHARE_TEXT = '100 %';

type SummaryMode = 'full' | 'compact';
type LabelMode = 'full' | 'compact';
type LegendAttempt = [boolean, SummaryMode, boolean];

const LEGEND_ATTEMPTS: LegendAttempt[] = [
  [true, 'full', true],
  [false, 'full', true],
  [true, 'full', false],
  [false, 'full', false],
  [false, 'compact', false],
];

export interface LegendPlanInput {
  width: number;
  height: number;
  fontPx: number;
  content: LegendContent;
}

export interface LegendPlan {
  fits: boolean;
  labels: 'full' | 'compact';
  showEmpty: boolean;
  summary: 'full' | 'compact';
  statistics: boolean;
  lineHeight: number;
  rowHeight: number;
}

interface PlanMetrics {
  width: number;
  fontPx: number;
  innerWidth: number;
  lineHeight: number;
  rowHeight: number;
}

export function lineHeightFor(fontPx: number): number {
  return Math.ceil(fontPx * LINE_HEIGHT_RATIO);
}

function textWidth(text: string, fontPx: number): number {
  return text.length * fontPx * CHAR_WIDTH_RATIO;
}

function wrappedLines(text: string, availableWidth: number, fontPx: number): number {
  const width = Math.max(availableWidth, 1);
  const spaceWidth = textWidth(' ', fontPx);
  let lineCount = 1;
  let lineWidth = 0;

  for (const word of text.split(/\s+/)) {
    const wordWidth = textWidth(word, fontPx);
    const gap = lineWidth > 0 ? spaceWidth : 0;

    if (lineWidth > 0 && lineWidth + gap + wordWidth > width) {
      lineCount += 1;
      lineWidth = 0;
    }

    const occupied = lineWidth + (lineWidth > 0 ? spaceWidth : 0) + wordWidth;
    const wordLineCount = Math.max(1, Math.ceil(occupied / width));
    lineCount += wordLineCount - 1;
    lineWidth = occupied - (wordLineCount - 1) * width;
  }

  return lineCount;
}

function sumLines(texts: string[], availableWidth: number, fontPx: number): number {
  return texts.reduce((total, text) => total + wrappedLines(text, availableWidth, fontPx), 0);
}

function metricLines(metric: LegendMetric, width: number, fontPx: number): number {
  if (!metric.label) {
    return wrappedLines(metric.value, width, fontPx);
  }

  const labelWidth = METRIC_LABEL_WIDTH_EM * fontPx;
  const valueWidth = width - labelWidth - METRIC_COLUMN_GAP;
  const mainLines = Math.max(
    wrappedLines(metric.label, labelWidth, fontPx),
    wrappedLines(metric.value, valueWidth, fontPx)
  );
  const detailLines = metric.detail ? wrappedLines(metric.detail, width, fontPx) : 0;

  return mainLines + detailLines;
}

function widestText(labels: string[], fontPx: number): number {
  return Math.max(0, ...labels.map((label) => textWidth(label, fontPx)));
}

function labelsFitFull(content: LegendContent, metrics: PlanMetrics, labelWidth: number): boolean {
  const fullLabels = [...content.rows.map((row) => row.full), ...(content.calm ? [content.calm.full] : [])];
  const fullRanges = content.rows.flatMap((row) => (row.range === undefined ? [] : [row.range]));

  if (fullRanges.length === 0) {
    return widestText(fullLabels, metrics.fontPx) <= labelWidth;
  }

  const rangeWidth = Math.min(
    metrics.fontPx * LEGEND_RANGE_WIDTH_EM,
    metrics.innerWidth -
      LEGEND_SWATCH_SIZE -
      2 * LEGEND_CELL_GAP -
      metrics.fontPx * (LEGEND_BEAUFORT_WIDTH_EM + LEGEND_SHARE_WIDTH_EM)
  );
  const calmLabels = content.calm ? [content.calm.full] : [];
  const beaufortWidth = metrics.fontPx * LEGEND_BEAUFORT_WIDTH_EM;

  return (
    rangeWidth >= metrics.fontPx * LEGEND_RANGE_WIDTH_EM &&
    widestText(fullRanges, metrics.fontPx) <= rangeWidth &&
    widestText(calmLabels, metrics.fontPx) <= rangeWidth + beaufortWidth
  );
}

function planOf(
  metrics: PlanMetrics,
  labels: LabelMode,
  showEmpty: boolean,
  summary: SummaryMode,
  statistics: boolean,
  fits = false
): LegendPlan {
  return {
    fits,
    labels,
    showEmpty,
    summary,
    statistics,
    lineHeight: metrics.lineHeight,
    rowHeight: metrics.rowHeight,
  };
}

function legendHeight(
  content: LegendContent,
  metrics: PlanMetrics,
  noteLines: number,
  showEmpty: boolean,
  summary: SummaryMode,
  statistics: boolean
): number {
  const populatedRows = content.rows.filter((row) => row.populated).length;
  const rowCount = (showEmpty ? content.rows.length : populatedRows) + (content.calm ? 1 : 0);
  const metricsList = [...content.summary, ...(statistics ? content.statistics : [])];
  const summaryLineCount =
    summary === 'full'
      ? metricsList.reduce((lines, metric) => lines + metricLines(metric, metrics.innerWidth, metrics.fontPx), 0)
      : content.compactSummary
        ? wrappedLines(content.compactSummary, metrics.innerWidth, metrics.fontPx)
        : 0;
  const summaryGroupGap = summary === 'full' ? metricsList.length * METRIC_GROUP_GAP : 0;

  return (
    2 * LEGEND_PADDING_Y +
    metrics.lineHeight +
    LEGEND_HEADER_GAP +
    rowCount * metrics.rowHeight +
    (summaryLineCount + noteLines > 0 ? LEGEND_FOOTER_OVERHEAD : 0) +
    summaryGroupGap +
    (summaryLineCount + noteLines) * metrics.lineHeight
  );
}

export function planLegend({ width, height, fontPx, content }: LegendPlanInput): LegendPlan {
  const lineHeight = lineHeightFor(fontPx);
  const rowHeight = lineHeight + ROW_PADDING;
  const innerWidth = width - 2 * LEGEND_PADDING_X;
  const labelWidth = innerWidth - LEGEND_SWATCH_SIZE - 2 * LEGEND_CELL_GAP - textWidth(WIDEST_SHARE_TEXT, fontPx);
  const metrics: PlanMetrics = { width, fontPx, innerWidth, lineHeight, rowHeight };
  const labels: LabelMode = labelsFitFull(content, metrics, labelWidth) ? 'full' : 'compact';

  if (labels === 'compact') {
    const compactLabels = [...content.rows.map((row) => row.compact), ...(content.calm ? [content.calm.compact] : [])];

    if (widestText(compactLabels, fontPx) > labelWidth) {
      return planOf(metrics, labels, false, 'compact', false);
    }
  }

  const noteLines = sumLines(content.notes, innerWidth, fontPx);
  const chosen = LEGEND_ATTEMPTS.find(
    ([showEmpty, summary, statistics]) =>
      legendHeight(content, metrics, noteLines, showEmpty, summary, statistics) <= height
  );

  return chosen
    ? planOf(metrics, labels, chosen[0], chosen[1], chosen[2], true)
    : planOf(metrics, labels, false, 'compact', false);
}

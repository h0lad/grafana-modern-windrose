import type { LegendPlacement } from '../types';
import type { LegendPlan } from './legendPlan';

export const MIN_PLOT_RADIUS = 28;
export const LEGEND_MAX_WIDTH = 300;

const FONT_SIZE_RATIO = 0.86;
const MIN_FONT_PX = 9;
const MAX_FONT_PX = 13;
const LEGEND_RIGHT_MAX_SHARE = 0.36;
const LEGEND_RIGHT_MIN_PX = 190;
const LEGEND_BOTTOM_MAX_SHARE = 0.4;
const LEGEND_BOTTOM_MIN_PX = 110;
const LEGEND_BOTTOM_MAX_PX = 240;
const PLOT_PADDING_PX = 24;

export interface PanelLayout {
  empty: boolean;
  legend: 'right' | 'bottom' | 'hidden';
  plotW: number;
  plotH: number;
  legendW: number;
  legendH: number;
}

export interface ChosenLayout {
  layout: PanelLayout;
  plan?: LegendPlan;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function emptyLayout(width: number, height: number): PanelLayout {
  return {
    empty: true,
    legend: 'hidden',
    plotW: Math.max(width, 0),
    plotH: Math.max(height, 0),
    legendW: 0,
    legendH: 0,
  };
}

function fullLayout(width: number, height: number): PanelLayout {
  return {
    empty: false,
    legend: 'hidden',
    plotW: width,
    plotH: height,
    legendW: 0,
    legendH: 0,
  };
}

function rightLayout(width: number, height: number, full: PanelLayout, plotMinSize: number): PanelLayout {
  const legendW = clamp(Math.round(width * LEGEND_RIGHT_MAX_SHARE), LEGEND_RIGHT_MIN_PX, LEGEND_MAX_WIDTH);
  const plotW = width - legendW;

  return plotW >= plotMinSize && height >= plotMinSize ? { ...full, legend: 'right', plotW, legendW } : full;
}

function bottomLayout(width: number, height: number, full: PanelLayout, plotMinSize: number): PanelLayout {
  const legendH = clamp(Math.round(height * LEGEND_BOTTOM_MAX_SHARE), LEGEND_BOTTOM_MIN_PX, LEGEND_BOTTOM_MAX_PX);
  const plotH = height - legendH;

  return plotH >= plotMinSize && width >= plotMinSize ? { ...full, legend: 'bottom', plotH, legendH } : full;
}

export function computeLayout(widthIn: number, heightIn: number, placement: LegendPlacement): PanelLayout {
  const width = Number.isFinite(widthIn) ? Math.floor(widthIn) : 0;
  const height = Number.isFinite(heightIn) ? Math.floor(heightIn) : 0;

  if (width <= 1 || height <= 1) {
    return emptyLayout(width, height);
  }

  let legend: PanelLayout['legend'] = placement;

  if (legend === 'right' && width < 1.3 * height) {
    legend = 'bottom';
  }

  const full = fullLayout(width, height);

  if (legend === 'hidden') {
    return full;
  }

  const plotMinSize = 2 * (MIN_PLOT_RADIUS + PLOT_PADDING_PX);

  return legend === 'right'
    ? rightLayout(width, height, full, plotMinSize)
    : bottomLayout(width, height, full, plotMinSize);
}

export function labelFontPx(themeFontSize: number): number {
  return Math.max(MIN_FONT_PX, Math.min(MAX_FONT_PX, Math.round(themeFontSize * FONT_SIZE_RATIO)));
}

export function chooseLayout(
  width: number,
  height: number,
  placement: LegendPlacement,
  planFor: (legendWidth: number, legendHeight: number) => LegendPlan
): ChosenLayout {
  const preferred = computeLayout(width, height, placement);

  if (preferred.legend === 'hidden') {
    return { layout: preferred };
  }

  const tryLayout = (layout: PanelLayout): ChosenLayout | undefined => {
    const planWidth = layout.legend === 'right' ? layout.legendW : layout.plotW;
    const planHeight = layout.legend === 'bottom' ? layout.legendH : layout.plotH;
    const plan = planFor(planWidth, planHeight);

    return plan.fits ? { layout, plan } : undefined;
  };
  const preferredPlan = tryLayout(preferred);

  if (preferredPlan) {
    return preferredPlan;
  }

  if (preferred.legend === 'right') {
    const bottom = computeLayout(width, height, 'bottom');

    if (bottom.legend === 'bottom') {
      const bottomPlan = tryLayout(bottom);

      if (bottomPlan) {
        return bottomPlan;
      }
    }
  }

  return { layout: computeLayout(width, height, 'hidden') };
}

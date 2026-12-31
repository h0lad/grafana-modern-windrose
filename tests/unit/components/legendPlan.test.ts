import type { LegendContent } from '../../../src/model/describe';
import type { LegendPlan } from '../../../src/components/legendPlan';
import {
  LEGEND_FOOTER_OVERHEAD,
  LEGEND_HEADER_GAP,
  METRIC_GROUP_GAP,
  lineHeightFor,
  planLegend,
} from '../../../src/components/legendPlan';
import { chooseLayout, labelFontPx } from '../../../src/components/layout';

const FONT_PX = 12;

function makeContent(overrides: Partial<LegendContent> = {}): LegendContent {
  const rows = Array.from({ length: 7 }, (_, i) => ({
    index: i,
    full: `${i}.0–${i + 1}.0 m/s · Bft ${i + 1}`,
    compact: `Bft ${i + 1}`,
    share: `${i} %`,
    percentage: i,
    populated: i < 3,
  }));
  return {
    rows,
    calm: { full: 'Calm (< 0.5 m/s)', compact: 'Calm', share: '3 %' },
    summary: [
      { label: 'Mean', value: '6.5 m/s' },
      { label: 'Prevailing', value: 'N (37.5 %)' },
      { label: '', value: 'One missing direction excluded' },
      { label: '', value: 'One invalid speed excluded' },
    ],
    statistics: [],
    compactSummary: 'n 8 · calm 3 % · mean 6.5 m/s · max 10 m/s · N 37.5 %',
    notes: [],
    unit: 'm/s',
    ...overrides,
  };
}

const plan = (width: number, height: number, content = makeContent()): LegendPlan =>
  planLegend({ width, height, fontPx: FONT_PX, content });

describe('planLegend', () => {
  it('keeps everything in a large legend', () => {
    expect(plan(400, 600)).toMatchObject({ fits: true, labels: 'full', showEmpty: true, summary: 'full' });
  });

  it('switches to compact labels when the full labels do not fit the width', () => {
    expect(plan(190, 600)).toMatchObject({ fits: true, labels: 'compact' });
  });

  it('hides empty classes before shrinking the summary', () => {
    const rowsAndSummaryHeight = plan(400, 600);
    expect(rowsAndSummaryHeight.showEmpty).toBe(true);
    const lineHeight = lineHeightFor(FONT_PX);
    const needsHiding = plan(
      400,
      8 +
        lineHeight +
        LEGEND_HEADER_GAP +
        4 * (lineHeight + 4) +
        LEGEND_FOOTER_OVERHEAD +
        4 * (lineHeight + METRIC_GROUP_GAP)
    );
    expect(needsHiding).toMatchObject({ fits: true, showEmpty: false, summary: 'full' });
  });

  it('then shrinks the summary to one line', () => {
    const lineHeight = lineHeightFor(FONT_PX);
    const tight = plan(
      400,
      8 + lineHeight + LEGEND_HEADER_GAP + 4 * (lineHeight + 4) + LEGEND_FOOTER_OVERHEAD + 2 * lineHeight
    );
    expect(tight).toMatchObject({ fits: true, showEmpty: false, summary: 'compact' });
  });

  it('reports that nothing fits when even the smallest variant is too large', () => {
    expect(plan(400, 40).fits).toBe(false);
    expect(plan(60, 600).fits).toBe(false);
  });

  it('counts wrapped note lines and works without calm row', () => {
    const notes = ['x'.repeat(200)];
    expect(plan(400, 140, makeContent({ notes, calm: undefined })).fits).toBe(false);
    expect(plan(400, 600, makeContent({ notes, calm: undefined })).fits).toBe(true);
  });

  it('handles empty content', () => {
    expect(plan(200, 100, makeContent({ rows: [], calm: undefined, summary: [], compactSummary: '' })).fits).toBe(true);
  });

  it('uses the space freed by a hidden statistics block without reserving a footer', () => {
    const content = makeContent({ summary: [], statistics: [], compactSummary: '' });
    const lineHeight = lineHeightFor(FONT_PX);
    const height = 8 + lineHeight + LEGEND_HEADER_GAP + 8 * (lineHeight + 4);
    expect(plan(400, height, content)).toMatchObject({ fits: true, showEmpty: true });
    expect(plan(400, height, { ...content, notes: ['A warning'] }).showEmpty).toBe(false);
    expect(plan(400, 40, content).fits).toBe(false);
  });
});

describe('labelFontPx', () => {
  it('scales and clamps the theme font size', () => {
    expect(labelFontPx(14)).toBe(12);
    expect(labelFontPx(4)).toBe(9);
    expect(labelFontPx(40)).toBe(13);
  });
});

describe('chooseLayout', () => {
  const fitsAlways = (): LegendPlan => ({
    fits: true,
    labels: 'full',
    showEmpty: true,
    summary: 'full',
    statistics: true,
    lineHeight: 17,
    rowHeight: 21,
  });
  const fitsNever = (): LegendPlan => ({ ...fitsAlways(), fits: false });

  it('keeps the preferred placement when the legend fits', () => {
    const chosen = chooseLayout(800, 400, 'right', fitsAlways);
    expect(chosen.layout.legend).toBe('right');
    expect(chosen.plan?.fits).toBe(true);
  });

  it('falls back to the bottom when the right legend does not fit', () => {
    const chosen = chooseLayout(800, 400, 'right', (w, h) => (h < 400 ? fitsAlways() : fitsNever()));
    expect(chosen.layout.legend).toBe('bottom');
  });

  it('drops the legend when nothing fits', () => {
    const chosen = chooseLayout(800, 400, 'right', fitsNever);
    expect(chosen.layout.legend).toBe('hidden');
    expect(chosen.plan).toBeUndefined();
  });

  it('drops a bottom legend that does not fit', () => {
    expect(chooseLayout(400, 600, 'bottom', fitsNever).layout.legend).toBe('hidden');
  });

  it('never plans a legend when hidden or empty', () => {
    const planFor = jest.fn(fitsAlways);
    expect(chooseLayout(800, 400, 'hidden', planFor).plan).toBeUndefined();
    expect(chooseLayout(0, 0, 'right', planFor).layout.empty).toBe(true);
    expect(planFor).not.toHaveBeenCalled();
  });
});

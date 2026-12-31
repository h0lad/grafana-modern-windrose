import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { dir, frame, speed } from '../../fixtures/frames';
import { sampleAnalysis, sampleFrame, sectorInfosOf } from '../../fixtures/analysis';
import { analyze } from '../../../src/model/pipeline';
import { blueRamp } from '../../../src/model/colors';
import { Legend, Notes } from '../../../src/components/Legend';
import { planLegend } from '../../../src/components/legendPlan';
import { Rose, annularSector } from '../../../src/components/Rose';
import { Tooltip } from '../../../src/components/Tooltip';
import { describeSector, legendContent } from '../../../src/model/describe';
import { useTheme2 } from '@grafana/ui';

jest.mock('@grafana/ui', () => {
  const actual = jest.requireActual('@grafana/ui');
  return { ...actual, useTheme2: jest.fn(actual.useTheme2) };
});

const mockedUseTheme = useTheme2 as jest.Mock;
const colors = blueRamp(7, false);

function renderLegend(analysis = sampleAnalysis(), width = 240, height = 400) {
  const plan = planLegend({ width, height, fontPx: 12, content: legendContent(analysis) });
  return render(<Legend analysis={analysis} colors={colors} width={width} height={height} plan={plan} fontPx={12} />);
}

function renderRose(
  analysis = sampleAnalysis(),
  size = { width: 400, height: 400 },
  handlers = { onActivate: jest.fn(), onDeactivate: jest.fn() },
  activeSector: number | null = null
) {
  render(
    <Rose
      analysis={analysis}
      colors={colors}
      sectorInfos={sectorInfosOf(analysis)}
      width={size.width}
      height={size.height}
      activeSector={activeSector}
      {...handlers}
    />
  );
  return handlers;
}

describe('annularSector', () => {
  it('draws a wedge from the center and uses the large arc flag above 180 degrees', () => {
    expect(annularSector(0, 0, 0, 10, 0, 90)).toBe('M0 0L0 -10A10 10 0 0 1 10 0Z');
    expect(annularSector(0, 0, 0, 10, 0, 270)).toContain('0 1 1');
  });

  it('draws a ring segment between two radii', () => {
    const path = annularSector(0, 0, 5, 10, 0, 90);
    expect(path).toBe('M0 -5L0 -10A10 10 0 0 1 10 0L5 0A5 5 0 0 0 0 -5Z');
    expect(annularSector(0, 0, 5, 10, 0, 270)).toContain('A5 5 0 1 0');
  });
});

describe('Rose', () => {
  it('draws 16 sector groups with labels, rings and the calm circle', () => {
    renderRose();
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
    expect(screen.getByTestId('windrose-calm')).toHaveTextContent('20 %');
    expect(screen.getByTestId('windrose-ring-labels').querySelectorAll('text').length).toBeGreaterThan(0);
    expect(screen.getByTestId('windrose-compass').querySelectorAll('text')).toHaveLength(16);
    expect(screen.queryByTestId('windrose-empty')).not.toBeInTheDocument();
  });

  it('colours segments by class index', () => {
    renderRose();
    const north = screen.getAllByTestId('windrose-sector')[0];
    const fills = Array.from(north.querySelectorAll('path[fill]:not([fill="none"])')).map((p) =>
      p.getAttribute('fill')
    );
    expect(fills).toEqual([colors[0], colors[6]]);
  });

  it('forwards hover, focus, blur, leave and Escape to the handlers', () => {
    const handlers = renderRose(sampleAnalysis(), { width: 400, height: 400 }, undefined, 4);
    const sector = screen.getAllByTestId('windrose-sector')[4];
    fireEvent.mouseEnter(sector, { clientX: 5, clientY: 6 });
    expect(handlers.onActivate).toHaveBeenLastCalledWith(4, { x: 5, y: 6 });
    fireEvent.mouseMove(sector, { clientX: 7, clientY: 8 });
    expect(handlers.onActivate).toHaveBeenLastCalledWith(4, { x: 7, y: 8 });
    fireEvent.focus(sector);
    expect(handlers.onActivate).toHaveBeenLastCalledWith(4, expect.objectContaining({ x: expect.any(Number) }));
    fireEvent.mouseLeave(sector);
    fireEvent.blur(sector);
    fireEvent.keyDown(sector, { key: 'Escape' });
    fireEvent.keyDown(sector, { key: 'a' });
    expect(handlers.onDeactivate).toHaveBeenCalledTimes(3);
  });

  it('highlights the active sector', () => {
    renderRose(sampleAnalysis(), { width: 400, height: 400 }, undefined, 0);
    const outline = screen.getAllByTestId('windrose-sector')[0].querySelector('path[pointer-events="all"]')!;
    expect(outline.getAttribute('stroke-width')).toBe('1.5');
  });

  it('omits the calm circle when calms are excluded', () => {
    renderRose(sampleAnalysis({ calmDisplay: 'exclude' }));
    expect(screen.queryByTestId('windrose-calm')).not.toBeInTheDocument();
  });

  it('hides the calm percentage text in a small circle', () => {
    renderRose(sampleAnalysis(), { width: 90, height: 90 });
    expect(screen.getByTestId('windrose-calm')).not.toHaveTextContent('%');
  });

  it('draws only the empty frame and a message without valid samples', () => {
    renderRose(analyze([frame([speed([null, -1]), dir([0, 0])])], {}));
    expect(screen.getByTestId('windrose-empty')).toHaveTextContent('No valid wind samples');
    expect(screen.queryAllByTestId('windrose-sector')).toHaveLength(0);
    expect(screen.queryByTestId('windrose-ring-labels')).not.toBeInTheDocument();
    expect(screen.queryByTestId('windrose-calm')).not.toBeInTheDocument();
    expect(screen.getByTestId('windrose-grid').querySelectorAll('circle')).toHaveLength(1);
    expect(screen.getByTestId('windrose-compass')).toBeInTheDocument();
  });

  it('explains missing direction when speeds are valid', () => {
    renderRose(analyze([frame([speed([5]), dir(['N'])])], {}));
    expect(screen.getByTestId('windrose-empty')).toHaveTextContent('No samples with a usable direction');
  });

  it('skips the message on tiny plots and sectors below the minimum radius', () => {
    renderRose(analyze([frame([speed([null]), dir([0])])], {}), { width: 60, height: 60 });
    expect(screen.queryByTestId('windrose-empty')).not.toBeInTheDocument();
  });

  it('draws nothing but the svg for zero-size plots', () => {
    renderRose(sampleAnalysis(), { width: 0, height: 0 });
    expect(screen.getByTestId('windrose-svg')).toBeInTheDocument();
    expect(screen.queryByTestId('windrose-grid')).not.toBeInTheDocument();
    expect(screen.queryByTestId('windrose-compass')).not.toBeInTheDocument();
  });

  it('skips sectors on very small plots', () => {
    renderRose(sampleAnalysis(), { width: 56, height: 56 });
    expect(screen.queryAllByTestId('windrose-sector')).toHaveLength(0);
  });

  it('renders with a partial theme', () => {
    mockedUseTheme.mockReturnValue({});
    renderRose();
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
    mockedUseTheme.mockReset();
  });

  it('works for an analysis without data frame', () => {
    renderRose(analyze([], {}));
    expect(screen.queryAllByTestId('windrose-sector')).toHaveLength(0);
  });
});

describe('Legend', () => {
  it.each([500, 40])('renders no statistics footer or divider when hidden at height %p', (height) => {
    renderLegend(sampleAnalysis({ showStatistics: false }), 300, height);
    expect(screen.getByTestId('windrose-legend')).toHaveTextContent('Speed class');
    expect(screen.queryByTestId('windrose-summary')).not.toBeInTheDocument();
  });

  it('shows Beaufort-only labels once without an empty speed column', () => {
    renderLegend(sampleAnalysis({ displayUnit: 'bft' }), 300, 500);
    const rows = screen.getAllByTestId('windrose-legend-row');
    expect(rows).toHaveLength(7);
    expect(rows[0]).toHaveTextContent('Bft 1–2');
    expect(rows[0].querySelectorAll('td')).toHaveLength(3);
    expect(screen.queryAllByTestId('windrose-class-range')).toHaveLength(0);
  });
  it('lists the calm row, all seven classes with shares and the summary', () => {
    renderLegend(sampleAnalysis({ showStatistics: true }), 300, 500);
    expect(screen.getByTestId('windrose-legend-calm')).toHaveTextContent('20 %');
    const rows = screen.getAllByTestId('windrose-legend-row');
    expect(rows).toHaveLength(7);
    expect(rows[0].querySelector('[data-testid="windrose-class-range"]')).toHaveTextContent('0.5–3.4 m/s');
    expect(rows[0].querySelector('[data-testid="windrose-beaufort-label"]')).toHaveTextContent('Bft 1–2');
    expect(rows[0]).toHaveTextContent('20 %');
    expect(rows[2]).toHaveTextContent('0 %');
    expect(rows[6]).toHaveTextContent('≥ 17.2 m/s');
    expect(rows[6]).toHaveTextContent('Bft 8+');
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Mean: 9.1 m/s');
  });

  it('shows no calm row and a zero share when the denominator is empty', () => {
    const analysis = analyze([frame([speed([0.1], 'velocityms'), dir([0])])], { calmDisplay: 'exclude' });
    renderLegend(analysis, 300, 600);
    expect(screen.queryByTestId('windrose-legend-calm')).not.toBeInTheDocument();
    screen.getAllByTestId('windrose-legend-row').forEach((row) => expect(row).toHaveTextContent('0 %'));
  });

  it('renders for an analysis without bins', () => {
    renderLegend(analyze([], {}));
    expect(screen.queryAllByTestId('windrose-legend-row')).toHaveLength(0);
  });
});

describe('Legend degradation', () => {
  it('uses compact labels in a narrow legend', () => {
    renderLegend(sampleAnalysis(), 190, 400);
    expect(screen.getAllByTestId('windrose-legend-row')[0]).toHaveTextContent('Bft 1–2');
    expect(screen.getAllByTestId('windrose-legend-row')[0]).not.toHaveTextContent('m/s');
    expect(screen.getByTestId('windrose-legend-calm')).toHaveTextContent('Calm');
  });

  it('adds the unit to the header for compact non-Beaufort labels', () => {
    renderLegend(analyze([sampleFrame()], { classMode: 'custom', customBreaks: '0,2,5,10,20,30,40' }), 160, 400);
    expect(screen.getByTestId('windrose-legend')).toHaveTextContent('Speed class (m/s)');
    expect(screen.getByTestId('windrose-legend')).toHaveTextContent('2–5');
  });

  it('hides empty classes and shows the one-line summary when space is short', () => {
    renderLegend(sampleAnalysis({ showStatistics: true }), 400, 150);
    const rows = screen.getAllByTestId('windrose-legend-row');
    expect(rows.length).toBeLessThan(7);
    rows.forEach((row) => expect(row).not.toHaveTextContent(/\b0 %/));
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('mean 9.1 m/s');
  });
});

describe('Notes', () => {
  it('renders nothing without notes or warnings', () => {
    render(<Notes analysis={sampleAnalysis({ calmDisplay: 'center' })} />);
    expect(screen.queryByTestId('windrose-warning')).not.toBeInTheDocument();
  });

  it('renders warnings and notes', () => {
    render(<Notes analysis={analyze([frame([speed([5]), dir([0])])], { sectors: 7, customBreaks: 'x' })} />);
    expect(screen.getByTestId('windrose-warning')).toHaveTextContent('sector count 7 is not supported');
    expect(screen.getByTestId('windrose-note')).toHaveTextContent('assumes m/s');
  });

  it('renders nothing when there is no analysis content', () => {
    const analysis = { ...sampleAnalysis(), notes: [], warnings: [] };
    const { container } = render(<Notes analysis={analysis} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Tooltip', () => {
  const analysis = sampleAnalysis();
  const info = describeSector(analysis, 0, 'en');

  it.each([
    [10, 10, 'left', 'top'],
    [190, 190, 'right', 'bottom'],
  ])('anchors at %p/%p using %s and %s', (x, y, horizontal, vertical) => {
    render(<Tooltip info={info} colors={colors} x={x} y={y} width={200} height={200} />);
    const style = screen.getByTestId('windrose-tooltip').style;
    expect(style.getPropertyValue(horizontal)).not.toBe('');
    expect(style.getPropertyValue(vertical)).not.toBe('');
  });

  it('lists non-empty classes and the sector total without an arbitrary circular cumulative share', () => {
    render(<Tooltip info={info} colors={colors} x={10} y={10} width={200} height={200} />);
    const tooltip = screen.getByTestId('windrose-tooltip');
    expect(tooltip).toHaveTextContent('348.75°–11.25°');
    expect(tooltip).toHaveTextContent('0.5–3.4 m/s · Bft 1–2');
    expect(tooltip).toHaveTextContent('Sector total40 %');
    expect(tooltip).not.toHaveTextContent('Cumulative');
  });
});

it('renders the grid without segments if bin data is unavailable', () => {
  renderRose({ ...sampleAnalysis(), bin: undefined });
  expect(screen.getByTestId('windrose-svg')).toBeInTheDocument();
});

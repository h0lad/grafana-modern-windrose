import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { dateTime, getFieldColorModeForField, getFieldDisplayName } from '@grafana/data';
import type { TimeRange } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import type { WindRoseOptions } from '../../../src/types';
import { DEFAULT_OPTIONS } from '../../../src/types';
import { dir, frame, speed, time } from '../../fixtures/frames';
import { WindRosePanel } from '../../../src/components/WindRosePanel';

jest.mock('@grafana/data', () => {
  const actual = jest.requireActual('@grafana/data');
  return {
    ...actual,
    getFieldDisplayName: jest.fn(actual.getFieldDisplayName),
    getFieldColorModeForField: jest.fn(actual.getFieldColorModeForField),
  };
});

jest.mock('@grafana/ui', () => {
  const actual = jest.requireActual('@grafana/ui');
  return { ...actual, useTheme2: jest.fn(actual.useTheme2) };
});

jest.mock('@grafana/runtime', () => {
  const react = jest.requireActual('react');
  return {
    PanelDataErrorView: ({ message }: { message?: string }) =>
      react.createElement('div', { 'data-testid': 'panel-data-error' }, message),
  };
});

const goodFrame = frame([
  time([0, 60_000, 120_000, 180_000, 240_000]),
  speed([0.1, 2, 4.5, 9, 30], 'velocityms'),
  dir([0, 0, 90, 180, 350]),
]);

function renderPanel(
  series: unknown[],
  options: Partial<WindRoseOptions> | undefined = {},
  size: { width: number; height: number } = { width: 600, height: 300 },
  timeRange?: Pick<TimeRange, 'from' | 'to'>
) {
  const props = {
    data: { series, state: 'Done', timeRange: {} },
    options: options as WindRoseOptions,
    width: size.width,
    height: size.height,
    id: 1,
    fieldConfig: { defaults: {}, overrides: [] },
    timeRange,
  };
  return render(<WindRosePanel {...(props as unknown as React.ComponentProps<typeof WindRosePanel>)} />);
}

describe('WindRosePanel rendering', () => {
  it.each([
    ['right', 1000, 500],
    ['bottom', 500, 600],
    ['right', 600, 240],
  ] as const)('hides the statistics block with a %s legend at %p × %p', (legendPlacement, width, height) => {
    renderPanel([goodFrame], { showStatistics: false, legendPlacement }, { width, height });
    expect(screen.getByTestId('windrose-svg')).toBeInTheDocument();
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
    expect(screen.getByTestId('windrose-legend')).toHaveTextContent('Speed class');
    expect(screen.queryByTestId('windrose-summary')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Wind statistics' })).not.toBeInTheDocument();
    expect(screen.getByTestId('windrose-legend-calm')).toBeInTheDocument();
  });

  it('preserves warning messages when statistics are hidden', () => {
    renderPanel([goodFrame], { showNotes: true, showStatistics: false, sectors: 7 }, { width: 1000, height: 500 });
    expect(screen.getByTestId('windrose-warning')).toHaveTextContent('sector count 7 is not supported');
    expect(screen.queryByRole('table', { name: 'Wind statistics' })).not.toBeInTheDocument();
    expect(screen.getByTestId('windrose-summary')).not.toHaveTextContent('Mean:');
  });

  it('renders all extended Beaufort classes with distinct colours', () => {
    renderPanel(
      [frame([speed([18, 21, 25, 29, 33], 'velocityms'), dir([0, 0, 0, 0, 0])])],
      { extendBeaufort: true },
      { width: 1400, height: 800 }
    );
    expect(screen.getAllByTestId('windrose-legend-row')).toHaveLength(11);
    expect(screen.getAllByTestId('windrose-legend-row').at(-1)).toHaveTextContent('Bft 12');
    const fills = Array.from(
      screen.getAllByTestId('windrose-sector')[0].querySelectorAll('path[fill]:not([fill="none"])'),
      (path) => path.getAttribute('fill')
    );
    expect(new Set(fills).size).toBe(5);
    expect(fills.every((fill) => fill?.startsWith('#'))).toBe(true);
  });
  it('limits the displayed statistics to the selected time range', () => {
    renderPanel(
      [goodFrame],
      { showStatistics: true },
      { width: 1000, height: 500 },
      { from: dateTime(60_000), to: dateTime(180_000) }
    );
    const summary = screen.getByTestId('windrose-summary');
    expect(summary).toHaveTextContent('Mean: 5.2 m/s');
    expect(summary).toHaveTextContent('Min: 2 m/s');
    expect(summary).toHaveTextContent('from N (0°)');
    expect(summary).toHaveTextContent('Max: 9 m/s');
    expect(summary).toHaveTextContent('from S (180°)');
    expect(summary).not.toHaveTextContent('Last');
  });
  it('renders the svg with one group per sector and the legend', () => {
    renderPanel([goodFrame], { showStatistics: true }, { width: 1000, height: 500 });
    expect(screen.getByTestId('windrose-svg')).toBeInTheDocument();
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
    expect(screen.getByTestId('windrose-legend')).toHaveTextContent('Calm (< 0.5 m/s)');
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Mean: 9.1 m/s');
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Prevailing: N');
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Min: 0.1 m/s');
    expect(screen.getAllByTestId('windrose-metric-detail')[0]).toHaveTextContent('Below calm threshold (< 0.5 m/s)');
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Max: 30 m/s');
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('from N (350°)');
    expect(screen.getByTestId('windrose-summary')).not.toHaveTextContent('valid of');
  });

  it.each([4, 8, 12, 36])('renders %p sectors', (sectors) => {
    renderPanel([goodFrame], { sectors });
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(sectors);
  });

  it('sectors are focusable and labelled', () => {
    renderPanel([goodFrame]);
    const north = screen.getAllByTestId('windrose-sector')[0];
    expect(north).toHaveAttribute('tabindex', '0');
    expect(north.getAttribute('aria-label')).toMatch(/^N: 40 %/);
  });

  it('exposes an accessible summary and a hidden data table', () => {
    renderPanel([goodFrame]);
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', expect.stringMatching(/^Wind rose, 16 sectors/));
    const table = screen.getByTestId('windrose-data-table');
    expect(table.querySelectorAll('tbody tr')).toHaveLength(16);
  });

  it('shows the tooltip on focus and hides it on blur and Escape', () => {
    renderPanel([goodFrame]);
    const north = screen.getAllByTestId('windrose-sector')[0];
    fireEvent.focus(north);
    expect(screen.getByTestId('windrose-tooltip')).toHaveTextContent('Sector total');
    expect(screen.getByTestId('windrose-tooltip')).toHaveTextContent('40 %');
    fireEvent.blur(north);
    expect(screen.queryByTestId('windrose-tooltip')).not.toBeInTheDocument();
    fireEvent.focus(north);
    fireEvent.keyDown(north, { key: 'Escape' });
    expect(screen.queryByTestId('windrose-tooltip')).not.toBeInTheDocument();
  });

  it('shows the tooltip on hover', () => {
    renderPanel([goodFrame]);
    const east = screen.getAllByTestId('windrose-sector')[4];
    fireEvent.mouseEnter(east, { clientX: 10, clientY: 10 });
    expect(screen.getByTestId('windrose-tooltip')).toHaveTextContent('E');
    fireEvent.mouseLeave(east);
    expect(screen.queryByTestId('windrose-tooltip')).not.toBeInTheDocument();
  });

  it('uses German compass labels', () => {
    renderPanel([goodFrame], { compassLabels: 'de' });
    expect(screen.getByTestId('windrose-compass')).toHaveTextContent('O');
    expect(screen.getAllByTestId('windrose-sector')[4].getAttribute('aria-label')).toMatch(/^O: /);
  });

  it('switches the legend to the bottom for narrow panels', () => {
    renderPanel([goodFrame], {}, { width: 500, height: 600 });
    expect(screen.getByTestId('windrose-root')).toHaveAttribute('data-legend', 'bottom');
  });

  it('hides the legend but still shows warnings', () => {
    renderPanel([frame([speed([1]), dir([2])])], { showNotes: true, legendPlacement: 'hidden' });
    expect(screen.queryByTestId('windrose-legend')).not.toBeInTheDocument();
    expect(screen.getByTestId('windrose-note')).toHaveTextContent(/assumes m\/s/);
  });

  it('shows exclude-calm and weighting notes', () => {
    renderPanel([goodFrame], { showNotes: true, calmDisplay: 'exclude', weighting: 'time' });
    expect(screen.getByTestId('windrose-legend')).toHaveTextContent('excluded from the percentages');
    expect(screen.getByTestId('windrose-legend')).toHaveTextContent('weighted by the time');
  });

  it('uses the colour scheme palette without crashing', () => {
    const f = frame([speed([5], 'velocityms'), dir([0])]);
    f.fields[0].config.color = { mode: 'continuous-GrYlRd' };
    renderPanel([f], { palette: 'fieldScheme' });
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
  });

  it('renders with a custom color scale', () => {
    renderPanel([goodFrame], { palette: 'custom', paletteLow: '#112233', paletteHigh: '#ddeeff' });
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
  });
});

describe('WindRosePanel failure injection', () => {
  it('shows the PanelDataErrorView message for no data', () => {
    renderPanel([]);
    expect(screen.getByTestId('panel-data-error')).toHaveTextContent('No data');
  });

  it('shows the PanelDataErrorView message naming the available fields', () => {
    renderPanel([
      frame([
        { name: 'foo', values: [1] },
        { name: 'bar', values: [2] },
      ]),
    ]);
    expect(screen.getByTestId('panel-data-error')).toHaveTextContent(
      /Could not find a speed and direction field.*foo, bar/
    );
  });

  it('shows invalid-speed counts for all-null data', () => {
    renderPanel([frame([speed([null, null]), dir([null, null])])], { showStatistics: true });
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('2 samples with invalid speed excluded');
  });

  it('shows missing-direction counts', () => {
    renderPanel([frame([speed([5, 5], 'velocityms'), dir(['N', ''])])], { showStatistics: true });
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('2 samples with no usable direction excluded');
  });

  it.each([
    [0, 0],
    [1, 1],
    [0, 300],
    [300, 0],
    [20, 20],
    [60, 60],
    [100, 100],
    [-5, 100],
    [NaN, NaN],
  ])('renders without throwing at %p x %p', (width, height) => {
    expect(() => renderPanel([goodFrame], {}, { width, height })).not.toThrow();
    expect(screen.getByTestId('windrose-root')).toBeInTheDocument();
  });

  it('keeps all content inside tiny panels without the legend', () => {
    renderPanel([goodFrame], {}, { width: 120, height: 120 });
    expect(screen.queryByTestId('windrose-legend')).not.toBeInTheDocument();
    expect(screen.queryByTestId('windrose-ring-labels')).not.toBeInTheDocument();
  });

  it.each(['a,,3', '5,2', '-1,4'])('shows a warning for invalid custom breaks %p', (customBreaks) => {
    renderPanel([goodFrame], { showNotes: true, classMode: 'custom', customBreaks });
    expect(screen.getAllByTestId('windrose-warning')[0]).toHaveTextContent(/custom class breaks/);
  });

  it.each([0, -1, NaN])('renders for radialMax %p', (radialMax) => {
    renderPanel([goodFrame], { radialMax });
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
  });

  it.each([7, 0, 99])('renders 16 sectors and warns for unsupported sectors %p', (sectors) => {
    renderPanel([goodFrame], { showNotes: true, sectors });
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
    expect(screen.getAllByTestId('windrose-warning')[0]).toHaveTextContent(/sector count .* is not supported/);
  });

  it('renders with missing options object', () => {
    renderPanel([goodFrame], undefined);
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(DEFAULT_OPTIONS.sectors);
  });

  it('renders a single sample', () => {
    renderPanel([frame([speed([5], 'velocityms'), dir([45])])]);
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
  });

  it('renders duplicate and unsorted timestamps with time weighting', () => {
    const f = frame([time([60_000, 0, 0]), speed([5, 5, 5], 'velocityms'), dir([0, 90, 180])]);
    renderPanel([f], { weighting: 'time' });
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
  });
});

describe('WindRosePanel display unit', () => {
  it('shows no m/s text anywhere in a km/h panel', () => {
    const kmh = frame([speed([0.1, 2, 4.5, 9, 30], 'velocitykmh'), dir([0, 0, 90, 180, 350])]);
    const { container } = renderPanel([kmh], { showStatistics: true });
    expect(container.textContent).not.toContain('m/s');
    expect(screen.getByTestId('windrose-legend')).toHaveTextContent('km/h');
  });

  it('shows no m/s text in the tooltip of a km/h panel', () => {
    const kmh = frame([speed([0.1, 2, 4.5, 9, 30], 'velocitykmh'), dir([0, 0, 90, 180, 350])]);
    const { container } = renderPanel([kmh], { displayUnit: 'km/h' });
    fireEvent.focus(screen.getAllByTestId('windrose-sector')[0]);
    expect(container.textContent).not.toContain('m/s');
  });
});

describe('WindRosePanel size matrix', () => {
  const sizes = [0, 1, -1, NaN];
  it.each(sizes.flatMap((width) => sizes.map((height) => [width, height])))(
    'renders without throwing at %p x %p',
    (width, height) => {
      expect(() => renderPanel([goodFrame], {}, { width, height })).not.toThrow();
      expect(screen.getByTestId('windrose-root')).toBeInTheDocument();
      expect(screen.queryByTestId('windrose-svg')).not.toBeInTheDocument();
    }
  );
});

describe('WindRosePanel runtime faults', () => {
  const displayName = getFieldDisplayName as jest.Mock;
  const colorMode = getFieldColorModeForField as jest.Mock;
  const theme = useTheme2 as jest.Mock;
  const actualDisplayName = displayName.getMockImplementation()!;
  const actualColorMode = colorMode.getMockImplementation()!;
  const actualTheme = theme.getMockImplementation()!;
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    displayName.mockImplementation(actualDisplayName);
    colorMode.mockImplementation(actualColorMode);
    theme.mockImplementation(actualTheme);
    consoleError.mockRestore();
  });

  it('does not log errors during a normal render', () => {
    renderPanel([goodFrame]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('survives getFieldDisplayName throwing', () => {
    displayName.mockImplementation(() => {
      throw new Error('display name failure');
    });
    renderPanel([goodFrame]);
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('survives getFieldColorModeForField throwing', () => {
    colorMode.mockImplementation(() => {
      throw new Error('color failure');
    });
    const f = frame([speed([5], 'velocityms'), dir([0])]);
    f.fields[0].config.color = { mode: 'continuous-GrYlRd' };
    renderPanel([f], { palette: 'fieldScheme' });
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('reads Vector-like field values', () => {
    const f = frame([speed([0], 'velocityms'), dir([0])]);
    (f.fields[0] as { values: unknown }).values = { length: 1, get: () => 5 };
    (f.fields[1] as { values: unknown }).values = { length: 1, get: () => 0 };
    renderPanel([f], { showStatistics: true });
    expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Mean: 5 m/s');
  });

  it('survives value access that throws', () => {
    const f = frame([speed([1], 'velocityms'), dir([1])]);
    const hostile = new Proxy([1], {
      get(target, property) {
        if (property === 'length' || property === Symbol.iterator) {
          return Reflect.get(target, property);
        }
        throw new Error('access failure');
      },
      getPrototypeOf() {
        throw new Error('prototype failure');
      },
    });
    (f.fields[0] as { values: unknown }).values = hostile;
    renderPanel([f]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('shows the error view when the analysis fails', () => {
    const hostileSeries = new Proxy([goodFrame], {
      get(target, property, receiver) {
        if (property === 'filter') {
          throw new Error('series failure');
        }
        return Reflect.get(target, property, receiver);
      },
    });
    renderPanel(hostileSeries as unknown as unknown[]);
    expect(screen.getByTestId('windrose-error')).toHaveTextContent('Unexpected error: series failure');
  });

  it('shows the boundary fallback when rendering throws an Error', () => {
    theme.mockImplementation(() => {
      throw new Error('theme failure');
    });
    renderPanel([goodFrame]);
    expect(screen.getByTestId('windrose-error')).toHaveTextContent('Wind Rose failed to render: theme failure');
    expect(consoleError).toHaveBeenCalled();
  });

  it('shows the boundary fallback when rendering throws a non-Error', () => {
    theme.mockImplementation(() => {
      throw 'plain failure';
    });
    renderPanel([goodFrame]);
    expect(screen.getByTestId('windrose-error')).toHaveTextContent('Wind Rose failed to render: plain failure');
  });

  it('renders with a partial theme', () => {
    theme.mockReturnValue({ typography: {} });
    renderPanel([goodFrame]);
    expect(screen.getAllByTestId('windrose-sector')).toHaveLength(16);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('shows the fully empty message for all-invalid data', () => {
    renderPanel([frame([speed([null, -1]), dir([0, 0])])]);
    expect(screen.getByTestId('windrose-empty')).toHaveTextContent('No valid wind samples');
    expect(screen.queryByTestId('windrose-ring-labels')).not.toBeInTheDocument();
  });
});

it('uses configured speed bands exactly at their physical limits', () => {
  const f = frame([speed([4.9999999999, 5, 80], 'velocityms'), dir([0, 90, 180])]);
  const { container } = renderPanel(
    [f],
    {
      showStatistics: true,
      palette: 'speedStops',
      speedColors: [
        { from: 0, color: '#00ff00' },
        { from: 5, color: '#ff0000' },
        { from: 20, color: '#9900ff' },
      ],
    },
    { width: 1400, height: 900 }
  );
  const fills = [
    ...container.querySelectorAll(
      '[data-testid="windrose-sector"] path[fill]:not([fill="transparent"]):not([fill="none"])'
    ),
  ].map((path) => path.getAttribute('fill'));
  expect(fills).toEqual(['#00ff00', '#ff0000', '#9900ff']);
  expect(screen.getAllByTestId('windrose-legend-row')).toHaveLength(3);
  expect(screen.getByTestId('windrose-summary')).toHaveTextContent('80 m/s');
});

it('keeps the selected speed classification when a physical color gradient is used', () => {
  renderPanel(
    [goodFrame],
    { palette: 'speedStops', speedColorInterpolation: 'gradient' },
    { width: 1400, height: 900 }
  );
  expect(screen.getAllByTestId('windrose-legend-row')).toHaveLength(7);
});

it('handles missing data with the speed-color mode selected', () => {
  renderPanel([], { palette: 'speedStops' });
  expect(screen.getByTestId('panel-data-error')).toHaveTextContent('No data');
});

it('retains explicit speed ranges when a user palette is displayed with Beaufort labels', () => {
  renderPanel([goodFrame], { palette: 'speedStops', displayUnit: 'bft' }, { width: 1400, height: 900 });
  expect(screen.getAllByTestId('windrose-class-range')[0]).toHaveTextContent('0.5–1.6 m/s');
});

it('recomputes sectors and statistics when Last changes on the same table with a query timestamp', () => {
  const hour = 3600000;
  const end = Date.UTC(2026, 11, 31, 12, 15);
  const series = [
    frame([
      time([end, end, end]),
      { name: 'valid_time', values: [end - 20 * hour, end - hour, end + hour] },
      speed([4, 8, 24], 'velocityms'),
      dir([0, 90, 180]),
    ]),
  ];
  const props = {
    data: { series, state: 'Done' },
    options: { showStatistics: true },
    width: 1000,
    height: 500,
    id: 1,
    fieldConfig: { defaults: {}, overrides: [] },
  } as unknown as React.ComponentProps<typeof WindRosePanel>;
  const panel = (hours: number) => (
    <WindRosePanel
      {...props}
      timeRange={{ from: dateTime(end - hours * hour), to: dateTime(end), raw: { from: `now-${hours}h`, to: 'now' } }}
    />
  );
  const { rerender } = render(panel(24));
  expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Mean: 6 m/s');
  const north = () =>
    screen.getAllByTestId('windrose-sector')[0].querySelectorAll('path[fill]:not([fill="none"])').length;
  expect(north()).toBeGreaterThan(0);
  rerender(panel(6));
  expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Mean: 8 m/s');
  expect(north()).toBe(0);
});

it('keeps low coverage, the mean and clipped sectors visible without a legend', () => {
  const times = Array.from({ length: 12 }, (_, i) => 600000 * i);
  const wind = frame([
    time(times),
    speed(
      times.map(() => 4),
      'velocityms'
    ),
    dir(times.map((_, i) => (i % 2 ? 180 : 225))),
  ]);
  renderPanel(
    [wind],
    { legendPlacement: 'hidden', radialMax: 30, showMeanDirection: true },
    { width: 294, height: 282 },
    { from: dateTime(0), to: dateTime(43200000) }
  );
  expect(screen.getByTestId('windrose-coverage')).toHaveTextContent('16.7% covered');
  expect(screen.getByTestId('windrose-mean')).toHaveAttribute('transform', expect.stringContaining('rotate(202.5)'));
  expect(screen.getAllByTestId('windrose-overflow')).toHaveLength(2);
  expect(screen.getByTestId('windrose-svg').outerHTML).not.toMatch(/NaN|Infinity/);
});

it('omits the mean for opposing winds and keeps the sectors distinct', () => {
  const wind = frame([time([0, 1000, 2000, 3000]), speed([4, 4, 4, 4], 'velocityms'), dir([90, 270, 90, 270])]);
  renderPanel(
    [wind],
    { showMeanDirection: true },
    { width: 400, height: 300 },
    { from: dateTime(0), to: dateTime(4000) }
  );
  expect(screen.queryByTestId('windrose-mean')).toBeNull();
  expect(screen.getByTestId('windrose-coverage')).toHaveTextContent('100% covered');
  expect(screen.queryByTestId('windrose-overflow')).toBeNull();
});

it.each([true, false])('flags isolated observations with unknown coverage in dark mode %p', (isDark) => {
  const theme = useTheme2 as jest.Mock;
  const original = theme.getMockImplementation()!;
  theme.mockReturnValue({ isDark });
  try {
    renderPanel(
      [frame([time([1000]), speed([3], 'velocityms'), dir([180])])],
      { weighting: 'time', radialMode: 'linear' },
      { width: 360, height: 220 },
      { from: dateTime(0), to: dateTime(4000) }
    );
    expect(screen.getByTestId('windrose-coverage')).toHaveAttribute('fill', isDark ? '#ffbf69' : '#994500');
    expect(screen.getByTestId('windrose-empty')).toHaveTextContent('No time support');
  } finally {
    theme.mockImplementation(original);
  }
});

it('treats a short invalid series as zero coverage', () => {
  renderPanel(
    [frame([time([0]), speed([-1], 'velocityms'), dir([180])])],
    { weighting: 'time' },
    { width: 360, height: 220 },
    { from: dateTime(0), to: dateTime(4000) }
  );
  expect(screen.getByTestId('windrose-coverage')).toHaveTextContent('0% covered');
});

it.each([true, false])('keeps gusts separate from wind direction and speed in dark mode %p', (isDark) => {
  const theme = useTheme2 as jest.Mock;
  const original = theme.getMockImplementation()!;
  theme.mockReturnValue({ isDark });
  try {
    const wind = frame([
      time([0, 1000, 2000, 3000, 4000, 5000]),
      speed([144, 18, 36, 54, 72, -1], 'velocitykmh', 'gust'),
      speed([2, 2, 2, 2, 2, 2], 'velocityms'),
      dir([90, 90, 90, 90, 90, 90]),
    ]);
    renderPanel(
      [wind],
      { gustField: 'gust', displayUnit: 'm/s', legendPlacement: 'hidden' },
      { width: 375, height: 390 },
      { from: dateTime(1000), to: dateTime(5000) }
    );
    const distribution = screen.getByTestId('gust-distribution');
    expect(distribution).toHaveTextContent('Gust reports · n=4');
    expect(distribution).toHaveTextContent('Median 12.5 m/s');
    expect(distribution).toHaveTextContent('Max 20 m/s');
    expect(screen.getAllByTestId('windrose-sector')[4]).toHaveAccessibleName(/100 %/);
  } finally {
    theme.mockImplementation(original);
  }
});

it('shows missing gusts without substituting ordinary wind', () => {
  renderPanel([goodFrame], { gustField: 'absent' });
  expect(screen.getByText('No gust reports')).toBeInTheDocument();
});

it('keeps zero gusts on compact panels and avoids a Beaufort conversion of peaks', () => {
  const wind = frame([speed([3, 5]), dir([90, 90]), speed([0, null], undefined, 'gust')]);
  renderPanel(
    [wind],
    { gustField: 'gust', inputUnit: 'm/s', displayUnit: 'bft', legendPlacement: 'hidden' },
    { width: 230, height: 250 }
  );
  expect(screen.getByTestId('gust-distribution')).toHaveAccessibleName('Gusts · Max 0 m/s');
  expect(screen.getByTestId('windrose-svg').outerHTML).not.toMatch(/NaN|Infinity/);
});

it.each([200, 400])('labels the separate gust rose at %p px', (width) => {
  renderPanel(
    [frame([speed([4, 8, null, 3], undefined, 'peak'), dir([0, 90, 120, null], 'bearing')])],
    { gustRose: true, gustField: 'peak', gustDirectionField: 'bearing', legendPlacement: 'hidden', classMode: 'equal' },
    { width, height: 360 }
  );
  expect(screen.getByTestId('windrose-svg')).toHaveTextContent('n=2/3');
  if (width === 400) {
    expect(screen.getByTestId('windrose-svg')).toHaveTextContent('Invalid speeds 1');
  }
  expect(screen.queryByTestId('gust-distribution')).toBeNull();
});

it.each([
  [0, 'No directed gusts'],
  [-999, 'No valid gusts'],
] as const)('uses a readable gust empty state with speed %p', (v, message) => {
  renderPanel(
    [frame([speed([v], undefined, 'peak'), dir([null], 'bearing')])],
    { gustRose: true, gustField: 'peak', gustDirectionField: 'bearing', legendPlacement: 'hidden' },
    { width: 135, height: 240 }
  );
  expect(screen.getByTestId('windrose-empty')).toHaveTextContent(message);
  expect(Number(screen.getByTestId('windrose-empty').getAttribute('font-size'))).toBeGreaterThanOrEqual(10);
});

it.each([true, false])('flags missing gust speeds in dark mode %p', (isDark) => {
  const theme = useTheme2 as jest.Mock;
  const original = theme.getMockImplementation()!;
  theme.mockReturnValue({ isDark });
  try {
    renderPanel(
      [frame([speed([12, -999], undefined, 'peak'), dir([360, -999], 'bearing')])],
      { gustRose: true, gustField: 'peak', gustDirectionField: 'bearing', legendPlacement: 'hidden' },
      { width: 450, height: 420 }
    );
    expect(screen.getByText(/Invalid speeds 1/)).toHaveAttribute('fill', isDark ? '#ffbf69' : '#994500');
  } finally {
    theme.mockImplementation(original);
  }
});

it.each(['right', 'bottom', 'hidden'] as const)('hides the footer by default with the %s legend', (legendPlacement) => {
  renderPanel([frame([speed([4]), dir([0])])], { legendPlacement }, { width: 950, height: 600 });
  expect(screen.queryByTestId('windrose-summary')).toBeNull();
  expect(screen.queryByTestId('windrose-notes')).toBeNull();
  expect(screen.getByTestId('windrose-svg')).toBeVisible();
});
it('keeps diagnostics off when only statistics are enabled', () => {
  renderPanel([frame([speed([4]), dir([0])])], { showStatistics: true }, { width: 950, height: 600 });
  expect(screen.getByTestId('windrose-summary')).toHaveTextContent('Mean:');
  expect(screen.queryByTestId('windrose-notes')).toBeNull();
});

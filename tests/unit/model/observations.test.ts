import { DEFAULT_OPTIONS } from '../../../src/types';
import { dir, frame, speed, time } from '../../fixtures/frames';
import { statisticLines } from '../../../src/model/describe';
import type { Series } from '../../../src/model/extract';
import { RECENT_WINDOW_MS, selectTimeRange, windStatistics } from '../../../src/model/observations';
import { analyze } from '../../../src/model/pipeline';

const series = (speeds: number[], directions: number[], times?: number[]): Series => ({
  name: 'wind',
  speedMs: Float64Array.from(speeds),
  dir: Float64Array.from(directions),
  time: times ? Float64Array.from(times) : undefined,
  unit: 'm/s',
});
const range = { from: 0, to: 1_200_000 };
const recent = (speeds: number[], directions: number[], times = [1_000_000, 1_100_000, 1_200_000]) =>
  windStatistics([series(speeds, directions, times)], DEFAULT_OPTIONS, range).recent!;

describe('selected time range', () => {
  it('keeps both boundaries and excludes out-of-range or unknown times without modifying the input', () => {
    const input = series([9, 2, 4, 99, 7], [0, 90, 180, 270, 45], [-1, 0, 10, 11, NaN]);
    const selected = selectTimeRange([input], { from: 0, to: 10 })[0];
    expect(Array.from(selected.speedMs)).toEqual([2, 4]);
    expect(Array.from(selected.dir)).toEqual([90, 180]);
    expect(Array.from(selected.time!)).toEqual([0, 10]);
    expect(input.speedMs).toHaveLength(5);
  });

  it('keeps query results unchanged when no time column or range is available', () => {
    const input = [series([5], [90])];
    expect(selectTimeRange(input)).toBe(input);
    expect(selectTimeRange(input, range)[0]).toBe(input[0]);
  });

  it('applies the selected range to the rose, mean and extrema together', () => {
    const analysis = analyze(
      [frame([time([-1, 0, 10, 11]), speed([100, 2, 4, 99], 'velocityms'), dir([0, 90, 180, 270])])],
      {},
      undefined,
      { from: 0, to: 10 }
    );
    expect(analysis.bin?.counts.rows).toBe(2);
    expect(analysis.summary?.meanMs).toBe(3);
    expect(analysis.statistics).toMatchObject({
      minimum: { speedMs: 2, direction: 90 },
      maximum: { speedMs: 4, direction: 180 },
      recentIsSelectedRange: true,
    });
    expect(statisticLines(analysis, 'en')).toEqual(['Min: 2 m/s · from E (90°)', 'Max: 4 m/s · from S (180°)']);
  });
});

describe('wind extrema', () => {
  it('keeps each speed paired with its observed direction across series', () => {
    const result = windStatistics([series([4, 1], [90, 350]), series([9, 2], [225, 180])], DEFAULT_OPTIONS);
    expect(result.minimum).toEqual({ speedMs: 1, direction: 350 });
    expect(result.maximum).toEqual({ speedMs: 9, direction: 225 });
    expect(result.recent).toBeUndefined();
  });

  it('excludes invalid speeds, retains 150 m/s and applies the direction convention', () => {
    const result = windStatistics([series([-1, NaN, Infinity, 150.01, 150, 2], [0, 0, 0, 0, 90, 360])], {
      ...DEFAULT_OPTIONS,
      directionConvention: 'to',
    });
    expect(result.minimum).toEqual({ speedMs: 2, direction: 180 });
    expect(result.maximum).toEqual({ speedMs: 150, direction: 270 });
  });

  it('handles empty and entirely invalid series', () => {
    for (const input of [[], [series([NaN], [0])]]) {
      expect(windStatistics(input, DEFAULT_OPTIONS)).toMatchObject({ minimum: undefined, maximum: undefined });
    }
  });
});

describe('recent prevailing wind', () => {
  it('uses the final ten minutes of the selected range, independently of row order', () => {
    const result = recent([4, 6, 100, 2], [225, 226, 90, 224], [1_100_000, 1_200_000, 599_999, 1_000_000]);
    expect(result).toEqual({
      from: 600_000,
      to: 1_200_000,
      observedAt: 1_200_000,
      meanMs: 4,
      state: 'prevailing',
      direction: 225,
    });
    expect(result.to - result.from).toBe(RECENT_WINDOW_MS);
  });

  it('groups nearby directions in a fixed 22.5-degree sector and wraps North', () => {
    expect(recent([2, 4, 6], [359, 1, -2])).toMatchObject({ state: 'prevailing', direction: 0, meanMs: 4 });
  });

  it('does not turn equally frequent opposite winds into an invented mean direction', () => {
    const result = recent([4, 4], [0, 180], [1_000_000, 1_200_000]);
    expect(result.state).toBe('tied');
    expect(result.direction).toBeUndefined();
  });

  it('reports calm and missing direction separately', () => {
    expect(recent([0.1, 0.2, 0.3], [90, 90, 90])).toMatchObject({ state: 'calm' });
    expect(recent([4, 4, 4], [NaN, NaN, NaN])).toMatchObject({ state: 'no-direction' });
  });

  it('requires observations at distinct times and does not substitute stale observations', () => {
    expect(recent([4], [90], [1_200_000]).state).toBe('insufficient');
    expect(recent([4, 5], [90, 90], [1_200_000, 1_200_000]).state).toBe('insufficient');
    expect(recent([4, 5], [90, 90], [1, 2])).toMatchObject({ state: 'insufficient', observedAt: undefined });
    expect(recent([NaN, -1, 151], [90, 90, 90]).state).toBe('insufficient');
  });

  it('anchors the window to the latest observation when no range is supplied', () => {
    expect(windStatistics([series([2, 4], [90, 90], [30, 20])], DEFAULT_OPTIONS).recent).toMatchObject({
      to: 30,
      from: 30 - RECENT_WINDOW_MS,
      observedAt: 30,
      direction: 90,
    });
  });

  it('does not silently omit untimed series from a combined recent statistic', () => {
    const result = windStatistics(
      [series([2, 3], [90, 90], [1_000_000, 1_200_000]), series([9], [180])],
      DEFAULT_OPTIONS,
      range
    );
    expect(result.recent).toBeUndefined();
    expect(result.maximum?.speedMs).toBe(9);
  });

  it('respects the selected weighting mode', () => {
    const input = [series([2, 4, 6, 8], [90, 180, 180, 180], [600_000, 900_000, 900_001, 900_002])];
    expect(windStatistics(input, DEFAULT_OPTIONS, range).recent?.direction).toBe(180);
    expect(windStatistics(input, { ...DEFAULT_OPTIONS, weighting: 'time', maxGap: 600 }, range).recent?.direction).toBe(
      90
    );
  });
});

describe('statistical annotations', () => {
  const analysisOf = (speeds: number[], directions: number[], options = {}) =>
    analyze(
      [frame([time([1_000_000, 1_100_000, 1_200_000]), speed(speeds, 'velocityms'), dir(directions)])],
      options,
      undefined,
      range
    );

  it('distinguishes scalar mean speed from the prevailing sector in the recent window', () => {
    const analysis = analysisOf([2, 4, 6], [224, 225, 226]);
    expect(statisticLines(analysis, 'en')).toEqual([
      'Min: 2 m/s · from SW (224°)',
      'Max: 6 m/s · from SW (226°)',
      'Last 10 min: 4 m/s · Most frequent from SW (22.5° sectors)',
    ]);
    expect(statisticLines({ ...analysis, statistics: undefined }, 'en')).toEqual([]);
  });

  it('uses the requested compass language and convention', () => {
    const analysis = analysisOf([2, 4, 6], [270, 270, 270], { directionConvention: 'to' });
    expect(statisticLines(analysis, 'de')).toEqual([
      'Min: 2 m/s · towards O (90°)',
      'Max: 6 m/s · towards O (90°)',
      'Last 10 min: 4 m/s · Most frequent towards O (22.5° sectors)',
    ]);
  });

  it('does not assign a direction to calm or missing observations', () => {
    const analysis = analysisOf([0.1, 2, 9], [180, 90, NaN]);
    expect(statisticLines(analysis, 'en').slice(0, 2)).toEqual([
      'Min: 0.1 m/s · Below calm threshold (< 0.5 m/s)',
      'Max: 9 m/s · No usable direction measurement',
    ]);
  });

  it.each([
    [[0.1, 0.2, 0.3], [90, 90, 90], '0.2 m/s · Mean below calm threshold (< 0.5 m/s)'],
    [[2, 4, 6], [NaN, NaN, NaN], '4 m/s · No usable direction measurements'],
    [[2, 4, 6], [0, 120, 240], '4 m/s · Several directions share the highest frequency (22.5° sectors)'],
  ])('labels recent wind without inventing a direction', (speeds, directions, expected) => {
    expect(statisticLines(analysisOf(speeds, directions), 'en').at(-1)).toBe(`Last 10 min: ${expected}`);
  });

  it('states when a recent direction cannot be inferred', () => {
    const untimed = analyze([frame([speed([2, 4], 'velocityms'), dir([90, 90])])], {});
    expect(statisticLines(untimed, 'en').at(-1)).toBe('Last 10 min: — · Source data has no timestamps');
    expect(statisticLines(analysisOf([NaN, NaN, NaN], [90, 90, 90]), 'en')).toEqual([
      'Last 10 min: — · Fewer than two distinct observation times',
    ]);
  });

  it('keeps the recent sector width independent of the rose resolution', () => {
    for (const sectors of [4, 8, 12, 16, 36]) {
      expect(analysisOf([2, 4, 6], [359, 1, 2], { sectors }).statistics?.recent?.direction).toBe(0);
    }
  });
});

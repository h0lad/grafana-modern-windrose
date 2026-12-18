import { frame, speed, dir, time } from '../../fixtures/frames';
import { analyze } from '../../../src/model/pipeline';
import { DEFAULT_OPTIONS } from '../../../src/types';

const valid = frame([time([0, 60_000, 120_000]), speed([3, 4, 5], 'velocityms'), dir([0, 90, 180])]);

describe('failure injection: data', () => {
  it('shows no data for empty series', () => {
    const a = analyze([frame([speed([]), dir([])])], {});
    expect(a.status).toBe('no-data');
    expect(a.message).toBe('No data');
  });

  it('shows no data for frames without fields', () => {
    expect(analyze([frame([])], {}).status).toBe('no-data');
    expect(analyze([{ fields: [], length: 0 } as never], {}).status).toBe('no-data');
  });

  it('survives malformed frames', () => {
    expect(() => analyze([null as never, undefined as never, {} as never, { fields: 'x' } as never], {})).not.toThrow();
    expect(analyze([null as never], {}).status).toBe('no-data');
  });

  it('reports no-fields for fields of the wrong type', () => {
    const a = analyze(
      [
        frame([
          { name: 'speed', type: 'boolean', values: [true, false] },
          { name: 'dir', type: 'time', values: [1, 2] },
        ]),
      ],
      {}
    );
    expect(a.status).toBe('no-fields');
  });

  it('renders all-null data as invalid speeds', () => {
    const a = analyze([frame([speed([null, null]), dir([null, null])])], {});
    expect(a.status).toBe('ok');
    expect(a.summary?.invalidSpeed).toBe(2);
    expect(a.summary?.valid).toBe(0);
    expect(a.sectorPct.every((v) => v === 0)).toBe(true);
  });

  it('counts NaN, Infinity, negative and huge speeds as invalid', () => {
    const a = analyze(
      [frame([speed([NaN, Infinity, -Infinity, -3, 1e6, 151, 5], 'velocityms'), dir([0, 0, 0, 0, 0, 0, 0])])],
      {}
    );
    expect(a.summary?.invalidSpeed).toBe(6);
    expect(a.summary?.valid).toBe(1);
  });

  it('counts direction strings like "N" and "" as missing direction', () => {
    const a = analyze([frame([speed([5, 5, 5], 'velocityms'), dir(['N', '', 'NNE'])])], {});
    expect(a.summary?.missingDirection).toBe(3);
    expect(a.summary?.sectored).toBe(0);
  });

  it('truncates mismatched lengths between joined frames', () => {
    const a = analyze([frame([speed([1, 2, 3, 4], 'velocityms')]), frame([dir([0, 90])])], {});
    expect(a.status).toBe('ok');
    expect(a.summary?.rows).toBe(2);
    expect(a.warnings.join()).toMatch(/different lengths/);
  });

  it('copes with duplicate timestamps', () => {
    const a = analyze([frame([time([0, 0, 0, 60_000]), speed([3, 3, 3, 3], 'velocityms'), dir([0, 0, 90, 90])])], {
      weighting: 'time',
    });
    expect(a.status).toBe('ok');
    expect(a.sectorPct.reduce((x, y) => x + y, 0)).toBeCloseTo(100, 8);
  });

  it('copes with unsorted times', () => {
    const sorted = analyze([frame([time([0, 60_000, 120_000]), speed([3, 4, 5], 'velocityms'), dir([0, 90, 180])])], {
      weighting: 'time',
    });
    const shuffled = analyze([frame([time([120_000, 0, 60_000]), speed([5, 3, 4], 'velocityms'), dir([180, 0, 90])])], {
      weighting: 'time',
    });
    expect(Array.from(shuffled.sectorPct)).toEqual(Array.from(sorted.sectorPct));
  });

  it('handles a single sample', () => {
    const a = analyze([frame([time([0]), speed([5], 'velocityms'), dir([45])])], { weighting: 'time' });
    expect(a.status).toBe('ok');
    expect(a.sectorPct[2]).toBeCloseTo(100, 8);
  });

  it('handles two joined frames without overlap', () => {
    const a = analyze(
      [frame([time([0, 10]), speed([1, 2], 'velocityms')]), frame([time([1e9, 1e9 + 10]), dir([1, 2])])],
      {}
    );
    expect(a.status).toBe('ok');
    expect(a.warnings.join()).toMatch(/could not be joined/);
    expect(a.summary?.rows).toBe(0);
  });
});

describe('failure injection: options', () => {
  it.each(['a,,3', '5,2', '-1,4', '', 'x'])('falls back to Beaufort with a warning for custom breaks %p', (breaks) => {
    const a = analyze([valid], { classMode: 'custom', customBreaks: breaks });
    expect(a.status).toBe('ok');
    expect(a.classSet?.mode).toBe('beaufort');
    expect(a.warnings.join()).toMatch(/custom class breaks/);
  });

  it.each([0, -5, NaN, 'abc', null])('uses auto radial axis for radialMax %p', (value) => {
    const a = analyze([valid], { radialMax: value });
    expect(a.status).toBe('ok');
    expect(a.scale.fixed).toBe(false);
  });

  it.each([0, 3, 7, 17, 100, -4, NaN, '16x', null])('uses 16 sectors for unsupported sectors %p', (value) => {
    const a = analyze([valid], { sectors: value });
    expect(a.options.sectors).toBe(16);
    expect(a.status).toBe('ok');
  });

  it('applies defaults when options are missing', () => {
    for (const raw of [undefined, null, {}, { sectors: 8 }]) {
      const a = analyze([valid], raw);
      expect(a.status).toBe('ok');
      expect(a.options.calmThreshold).toBe(DEFAULT_OPTIONS.calmThreshold);
      expect(a.options.legendPlacement).toBe('right');
    }
  });

  it('does not crash on hostile option values', () => {
    const hostile = {
      classMode: {},
      calmDisplay: [],
      weighting: 5,
      inputUnit: 'furlongs',
      displayUnit: 7,
      maxGap: 'x',
      classStep: {},
      directionConvention: 1,
    };
    const a = analyze([valid], hostile);
    expect(a.status).toBe('ok');
  });
});

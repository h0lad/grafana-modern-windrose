import { DEFAULT_OPTIONS } from '../../../src/types';
import { normalizeOptions } from '../../../src/model/options';
import { mapOperatoOptions } from '../../../src/model/migrate';
import { buildClasses } from '../../../src/model/classes';
import { analyze } from '../../../src/model/pipeline';
import { sampleFrame } from '../../fixtures/analysis';
import { computeWeights, timeWeights } from '../../../src/model/weighting';

describe('statistics visibility', () => {
  it.each([undefined, null, 'false', 0])(
    'hides statistics and notes for an absent or invalid setting %p',
    (showStatistics) => {
      const { options } = normalizeOptions({ showStatistics, showNotes: showStatistics });
      expect(options.showStatistics).toBe(false);
      expect(options.showNotes).toBe(false);
    }
  );

  it.each([true, false])('preserves the saved visibility %p', (showStatistics) => {
    expect(normalizeOptions({ showStatistics }).options.showStatistics).toBe(showStatistics);
  });
});

describe('optional numeric settings', () => {
  it.each([null, ''])('uses defaults without warnings for an absent value %p', (value) => {
    const result = normalizeOptions({ calmThreshold: value, radialMax: value, classStep: value });
    expect(result.options).toMatchObject({ calmThreshold: 0.5, radialMax: undefined, classStep: 2 });
    expect(result.warnings).toEqual([]);
  });

  it.each([true, {}, [], ' ', 0, -1, Infinity, NaN])('rejects a nonpositive numeric option %p', (value) => {
    expect(normalizeOptions({ classStep: value, maxGap: value }).options).toMatchObject({
      classStep: 2,
      maxGap: undefined,
    });
  });

  it('accepts a positive radial maximum without warnings', () => {
    expect(normalizeOptions({ radialMax: 12 }).warnings).toEqual([]);
  });

  it.each([0, -1, Infinity, NaN])('ignores an invalid legacy class width %p', (speedBucketsSize) => {
    expect(mapOperatoOptions({ speedBucketsSize })).toEqual({});
  });

  it.each([0, -1, Infinity, NaN])('ignores an invalid legacy class count %p', (speedBucketsCount) => {
    expect(mapOperatoOptions({ speedBucketsSize: 2, speedBucketsCount })).toEqual({
      classMode: 'equal',
      classStep: 2,
    });
  });

  it('migrates a single class and ignores an unknown unit', () => {
    expect(mapOperatoOptions({ speedBucketsSize: 2, speedBucketsCount: 1, windSpeedUnit: 'unknown' })).toEqual({
      classMode: 'equal',
      classStep: 2,
      classCount: 1,
    });
  });

  it.each([null, 0, ''])('ignores an invalid legacy unit %p', (windSpeedUnit) => {
    expect(mapOperatoOptions({ windSpeedUnit })).toEqual({});
  });
});

describe('class fallback messages', () => {
  it('reports exactly how excess classes are merged', () => {
    const result = buildClasses({ ...DEFAULT_OPTIONS, classMode: 'equal', classCount: 9 }, 'm/s');
    expect(result.mode).toBe('equal');
    expect(result.notes).toEqual(['Only 7 classes can be shown. Speeds from 12 m/s upward are merged into one class.']);
    expect(analyze([sampleFrame()], { classMode: 'equal', classCount: 9 }).notes).toEqual(result.notes);
  });

  it('keeps a requested single equal class', () => {
    const result = buildClasses({ ...DEFAULT_OPTIONS, classMode: 'equal', classCount: 1 }, 'm/s');
    expect(result.warnings).toEqual([]);
    expect(result.classes).toEqual([{ index: 0, lowerMs: 0, upperMs: Infinity }]);
  });

  it('reports fallback values for invalid equal class settings', () => {
    expect(
      buildClasses({ ...DEFAULT_OPTIONS, classMode: 'equal', classStep: 0, classCount: 0 }, 'm/s').warnings
    ).toEqual([
      'Class width must be greater than 0. Using 2 instead.',
      'Number of classes must be at least 1. Using 6 instead.',
    ]);
    expect(buildClasses({ ...DEFAULT_OPTIONS, classMode: 'unknown' as never }, 'm/s').warnings).toEqual([
      'The class mode is not recognized, so the panel uses Beaufort classes.',
    ]);
  });
});

describe('gap validation', () => {
  const timestamps = Float64Array.from([0, 10, 20, 30, 1030]);

  it.each([0, Infinity, NaN, -1])('uses the automatic gap for invalid cap %p', (gap) => {
    expect(timeWeights(timestamps, gap)).toEqual(timeWeights(timestamps));
    expect(computeWeights([timestamps], 'time', gap)).toEqual(computeWeights([timestamps], 'time'));
  });
});

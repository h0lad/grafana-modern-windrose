import { frame, dir, speed, time } from '../../fixtures/frames';
import { ALLOWED_SECTORS, DEFAULT_OPTIONS } from '../../../src/types';
import type { Analysis } from '../../../src/model/pipeline';
import { analyze } from '../../../src/model/pipeline';

const goodFrame = frame([time([0, 60_000, 120_000]), speed([3, 4, 5], 'velocityms'), dir([0, 90, 180])]);

const HOSTILE_VALUES: Array<[string, unknown]> = [
  ['undefined', undefined],
  ['null', null],
  ['NaN', NaN],
  ['Infinity', Infinity],
  ['-1', -1],
  ['0', 0],
  ['huge', 1e308],
  ['string', 'text'],
  ['empty string', ''],
  ['object', { a: 1 }],
  ['array', [1, 2]],
  ['boolean', true],
];

function expectConsistent(analysis: Analysis) {
  expect(['ok', 'no-data', 'no-fields']).toContain(analysis.status);
  if (analysis.status !== 'ok') {
    return;
  }
  expect((ALLOWED_SECTORS as readonly number[]).includes(analysis.options.sectors)).toBe(true);
  expect(Number.isFinite(analysis.options.calmThreshold)).toBe(true);
  expect(analysis.options.calmThreshold).toBeGreaterThanOrEqual(0);
  const counts = analysis.bin!.counts;
  expect(counts.valid + counts.invalidSpeed).toBe(counts.rows);
  expect(counts.calm + counts.sectored + counts.missingDirection).toBe(counts.valid);
  expect(Array.from(analysis.matrixPct).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
  expect(Array.from(analysis.sectorPct).every((v) => Number.isFinite(v) && v >= 0 && v <= 100 + 1e-9)).toBe(true);
  expect(analysis.scale.rings.length).toBeGreaterThan(0);
}

describe('every option field with hostile values', () => {
  const optionKeys = Object.keys(DEFAULT_OPTIONS).concat(['maxGap', 'radialMax']);

  it.each(optionKeys.flatMap((key) => HOSTILE_VALUES.map(([label, value]) => [key, label, value] as const)))(
    'copes with %s = %s',
    (key, _label, value) => {
      const analysis = analyze([goodFrame], { [key]: value });
      if (key === 'gustRose' && value === true) {
        expect(analysis.status).toBe('no-fields');
        expect(analysis.message).toMatch(/gust direction/);
        return;
      }
      expect(analysis.status).toBe('ok');
      expectConsistent(analysis);
    }
  );
});

describe('every data value with hostile content', () => {
  const VALUES: Array<[string, unknown]> = [
    ['null', null],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['negative', -5],
    ['negative zero', -0],
    ['huge', 1e300],
    ['text with unit', '5 m/s'],
    ['decimal comma', '5,3'],
    ['padded number', ' 7 '],
    ['empty string', ''],
    ['boolean', true],
    ['object', { a: 1 }],
    ['array', [5]],
  ];

  it.each(VALUES)('copes with %s in the speed column', (_label, value) => {
    const analysis = analyze([frame([speed([value, 5, 6], 'velocityms'), dir([0, 90, 180])])], {});
    expectConsistent(analysis);
    expect(analysis.bin!.counts.rows).toBe(3);
  });

  it.each(VALUES)('copes with %s in the direction column', (_label, value) => {
    const analysis = analyze([frame([speed([5, 6, 7], 'velocityms'), dir([value, 90, 180])])], {});
    expectConsistent(analysis);
    expect(analysis.bin!.counts.valid).toBe(3);
  });

  it('classifies the interesting values precisely', () => {
    const counts = (value: unknown) => analyze([frame([speed([value], 'velocityms'), dir([0])])], {}).bin!.counts;
    expect(counts('5 m/s').invalidSpeed).toBe(1);
    expect(counts('5,3').invalidSpeed).toBe(1);
    expect(counts(' 7 ').sectored).toBe(1);
    expect(counts(-0).calm).toBe(1);
    expect(counts(1e300).invalidSpeed).toBe(1);
    expect(counts(true).invalidSpeed).toBe(1);
  });
});

describe('frame shapes', () => {
  it('copes with fields lacking values arrays', () => {
    const f = frame([speed([1]), dir([1])]);
    delete (f.fields[0] as { values?: unknown }).values;
    expectConsistent(analyze([f], {}));
  });

  it('copes with fields of different lengths', () => {
    expectConsistent(analyze([frame([speed([1, 2, 3], 'velocityms'), dir([1])])], {}));
    expectConsistent(analyze([frame([speed([1], 'velocityms'), dir([1, 2, 3])])], {}));
  });

  it('copes with zero-length frames next to valid ones', () => {
    expectConsistent(analyze([frame([speed([]), dir([])]), goodFrame], {}));
  });

  it('copes with duplicate field names', () => {
    const f = frame([speed([1, 2], 'velocityms'), speed([3, 4], 'velocityms'), dir([0, 90])]);
    expectConsistent(analyze([f], {}));
  });

  it.each([
    ['unsorted', [120_000, 0, 60_000]],
    ['duplicate', [0, 0, 0]],
    ['NaN', [NaN, NaN, NaN]],
    ['ISO strings', ['1970-01-01T00:00:00Z', '1970-01-01T00:01:00Z', 'not a date']],
    ['mixed', [0, NaN, 60_000]],
  ])('copes with %s times under time weighting', (_label, times) => {
    const f = frame([{ name: 'time', type: 'time', values: times }, speed([3, 4, 5], 'velocityms'), dir([0, 90, 180])]);
    const analysis = analyze([f], { weighting: 'time' });
    expectConsistent(analysis);
    expect(analysis.bin!.counts.rows).toBe(3);
  });
});

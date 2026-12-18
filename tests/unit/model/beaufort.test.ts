import { DEFAULT_OPTIONS } from '../../../src/types';
import { frame, speed, dir } from '../../fixtures/frames';
import { buildClasses, classIndexOf, classLabel } from '../../../src/model/classes';
import { normalizeOptions } from '../../../src/model/options';
import { analyze } from '../../../src/model/pipeline';

const options = { ...DEFAULT_OPTIONS, extendBeaufort: true };

describe('extended Beaufort scale', () => {
  it('keeps the existing grouped scale by default', () => {
    const result = buildClasses(DEFAULT_OPTIONS, 'bft');
    expect(result.classes).toHaveLength(7);
    expect(result.classes.at(-1)).toMatchObject({ lowerMs: 17.2, upperMs: Infinity, bftText: 'Bft 8+' });
  });

  it('shows every high-wind force through the open-ended standard force 12', () => {
    const result = buildClasses(options, 'bft');
    expect(result.classes).toHaveLength(11);
    expect(result.classes.slice(6)).toEqual([
      { index: 6, lowerMs: 17.2, upperMs: 20.8, bftText: 'Bft 8' },
      { index: 7, lowerMs: 20.8, upperMs: 24.5, bftText: 'Bft 9' },
      { index: 8, lowerMs: 24.5, upperMs: 28.5, bftText: 'Bft 10' },
      { index: 9, lowerMs: 28.5, upperMs: 32.7, bftText: 'Bft 11' },
      { index: 10, lowerMs: 32.7, upperMs: Infinity, bftText: 'Bft 12' },
    ]);
    expect(result.notes).toEqual([]);
    expect(classIndexOf(150, result.classes)).toBe(10);
  });

  it('groups forces above an explicit maximum without clipping any speed', () => {
    const result = buildClasses({ ...options, beaufortMax: 10 }, 'm/s');
    expect(result.classes).toHaveLength(10);
    expect(result.classes.slice(6).map((entry) => entry.bftText)).toEqual(['Bft 8', 'Bft 9', 'Bft 10', 'Bft 11+']);
    expect(result.classes.at(-1)).toMatchObject({ lowerMs: 28.5, upperMs: Infinity });
    expect(classIndexOf(28.5, result.classes)).toBe(9);
    expect(classIndexOf(150, result.classes)).toBe(9);
  });

  it.each([11, 12])('retains the natural force-12 end class for maximum %p', (beaufortMax) => {
    expect(buildClasses({ ...options, beaufortMax }, 'bft').classes.at(-1)?.bftText).toBe('Bft 12');
  });

  it('can show force 8 separately before grouping all higher winds', () => {
    const classes = buildClasses({ ...options, beaufortMax: 8 }, 'bft').classes;
    expect(classes.slice(6).map((entry) => entry.bftText)).toEqual(['Bft 8', 'Bft 9+']);
  });

  it.each([
    ['m/s', '≥ 32.7 m/s · Bft 12'],
    ['km/h', '≥ 118 km/h · Bft 12'],
    ['kn', '≥ 64 kn · Bft 12'],
    ['mph', '≥ 73 mph · Bft 12'],
    ['bft', 'Bft 12'],
  ] as const)('uses the correct open top bound in %s', (unit, label) => {
    const classes = buildClasses(options, unit).classes;
    expect(classLabel(classes.at(-1)!, unit)).toBe(label);
    expect(classLabel(classes[6], unit)).not.toContain('undefined');
  });

  it('counts each high-wind class and retains high-speed observations', () => {
    const analysis = analyze(
      [frame([speed([17.2, 20.8, 24.5, 28.5, 32.7, 80], 'velocityms'), dir([0, 0, 0, 0, 0, 0])])],
      options
    );
    expect(Array.from(analysis.bin!.matrix.slice(6, 11))).toEqual([1, 1, 1, 1, 2]);
    expect(analysis.bin?.denominator).toBe(6);
    expect(analysis.statistics?.maximum?.speedMs).toBe(80);
  });
});

describe('Beaufort option validation', () => {
  it.each([8, 9, 10, 11, 12, '10'])('accepts a maximum force %p', (beaufortMax) => {
    expect(normalizeOptions({ extendBeaufort: true, beaufortMax }).options).toMatchObject({
      extendBeaufort: true,
      beaufortMax: Number(beaufortMax),
    });
  });

  it.each([undefined, null, ''])('uses the full scale without warnings for an empty maximum %p', (beaufortMax) => {
    const result = normalizeOptions({ extendBeaufort: true, beaufortMax });
    expect(result.options.beaufortMax).toBeUndefined();
    expect(result.warnings).toEqual([]);
  });

  it.each([0, 7, 13, 9.5, NaN, Infinity, 'invalid', true])('rejects an invalid maximum %p', (beaufortMax) => {
    const result = normalizeOptions({ extendBeaufort: true, beaufortMax });
    expect(result.options.beaufortMax).toBeUndefined();
    expect(result.warnings).toEqual([
      'The maximum Beaufort class must be a whole number from 8 to 12; using the full scale through Bft 12 instead.',
    ]);
  });

  it('requires an explicit boolean to enable the expanded scale', () => {
    expect(normalizeOptions({ extendBeaufort: 'true' }).options.extendBeaufort).toBe(false);
    expect(normalizeOptions({}).options.extendBeaufort).toBe(false);
  });
});

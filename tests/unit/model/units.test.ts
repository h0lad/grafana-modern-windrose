import {
  BEAUFORT_UPPER_MS,
  fromMs,
  formatCalmThreshold,
  formatNumber,
  formatSpeed,
  isVelocityUnitId,
  msToBeaufort,
  resolveInputUnit,
  toMs,
  unitFromFieldUnit,
} from '../../../src/model/units';

describe('unit detection', () => {
  it.each([
    ['velocityms', 'm/s'],
    ['velocitykmh', 'km/h'],
    ['velocitymph', 'mph'],
    ['velocityknot', 'kn'],
    ['suffix: km/h', 'km/h'],
    ['suffix:km/h', 'km/h'],
    ['suffix: m/s', 'm/s'],
    ['suffix: kn', 'kn'],
    ['suffix: MPH', 'mph'],
    ['Suffix: KM/H', 'km/h'],
    ['suffix: kts', 'kn'],
  ])('%p -> %p', (u, e) => expect(unitFromFieldUnit(u)).toBe(e));
  it.each(['degree', 'suffix: foo', 'none', '', undefined, null, 5])('unknown %p', (u) =>
    expect(unitFromFieldUnit(u)).toBeUndefined()
  );
  it('velocity ids', () => {
    expect(isVelocityUnitId('velocityms')).toBe(true);
    expect(isVelocityUnitId('degree')).toBe(false);
    expect(isVelocityUnitId(3)).toBe(false);
  });
});

describe('conversions are exact', () => {
  it('km/h', () => {
    expect(toMs(36, 'km/h')).toBeCloseTo(10, 12);
    expect(fromMs(10, 'km/h')).toBeCloseTo(36, 12);
  });
  it('kn', () => {
    expect(toMs(1, 'kn')).toBe(1852 / 3600);
    expect(toMs(10, 'kn')).toBeCloseTo(5.14444, 4);
  });
  it('mph', () => {
    expect(toMs(1, 'mph')).toBe(0.44704);
    expect(fromMs(0.44704, 'mph')).toBe(1);
  });
  it('m/s identity', () => {
    expect(toMs(7.3, 'm/s')).toBe(7.3);
    expect(fromMs(7.3, 'm/s')).toBe(7.3);
  });
});

describe('beaufort', () => {
  it('exact bounds belong to the upper class', () => {
    BEAUFORT_UPPER_MS.forEach((b, i) => {
      expect(msToBeaufort(b)).toBe(i + 1);
      expect(msToBeaufort(b - 0.001)).toBe(i);
    });
    expect(msToBeaufort(0)).toBe(0);
    expect(msToBeaufort(100)).toBe(12);
  });
});

describe('resolveInputUnit', () => {
  it('explicit option wins', () => expect(resolveInputUnit('kn', 'velocityms')).toEqual({ unit: 'kn' }));
  it('auto uses field unit', () => expect(resolveInputUnit('auto', 'velocitykmh')).toEqual({ unit: 'km/h' }));
  it('auto without unit falls back to m/s with note', () => {
    const r = resolveInputUnit('auto', undefined);
    expect(r.unit).toBe('m/s');
    expect(r.note).toMatch(/assumes m\/s/);
  });
  it('undefined option behaves like auto', () => expect(resolveInputUnit(undefined, 'velocitymph').unit).toBe('mph'));
});

describe('formatting', () => {
  it('formatNumber', () => {
    expect(formatNumber(5)).toBe('5');
    expect(formatNumber(5.25, 1)).toBe('5.3');
    expect(formatNumber(5.5, 2)).toBe('5.5');
    expect(formatNumber(NaN)).toBe('–');
    expect(formatNumber(0.3, 2)).toBe('0.3');
  });
  it.each([
    [10, 'm/s', '10 m/s'],
    [4.44, 'm/s', '4.4 m/s'],
    [10, 'km/h', '36 km/h'],
    [1.2, 'km/h', '4.3 km/h'],
    [10, 'kn', '19 kn'],
    [2, 'kn', '3.9 kn'],
    [20, 'mph', '45 mph'],
    [3, 'mph', '6.7 mph'],
  ] as const)('formats %p m/s in %s with unit precision', (ms, unit, expected) => {
    expect(formatSpeed(ms, unit)).toBe(expected);
  });

  it('formatSpeed', () => {
    expect(formatSpeed(10, 'm/s')).toBe('10 m/s');
    expect(formatSpeed(10, 'km/h')).toBe('36 km/h');
    expect(formatSpeed(4, 'bft')).toBe('Bft 3');
    expect(formatSpeed(NaN, 'm/s')).toBe('–');
  });
});

describe('formatCalmThreshold', () => {
  it.each([
    ['m/s', '< 0.5 m/s'],
    ['km/h', '< 1.8 km/h'],
    ['kn', '< 1.0 kn'],
    ['mph', '< 1.1 mph'],
    ['bft', 'Bft 0'],
  ] as const)('formats 0.5 m/s in %s', (unit, expected) => {
    expect(formatCalmThreshold(0.5, unit)).toBe(expected);
  });

  it('drops the decimal from ten upwards', () => {
    expect(formatCalmThreshold(5, 'km/h')).toBe('< 18 km/h');
    expect(formatCalmThreshold(1.25, 'm/s')).toBe('< 1.25 m/s');
  });
});

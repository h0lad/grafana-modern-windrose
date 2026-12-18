import {
  BEAUFORT_UPPER_MS,
  MS_PER_UNIT,
  formatCalmThreshold,
  formatNumber,
  formatSpeed,
  isVelocityUnitId,
  msToBeaufort,
  resolveInputUnit,
  unitFromFieldUnit,
} from '../../../src/model/units';

describe('unitFromFieldUnit normalisation', () => {
  it('trims and lower-cases Grafana unit ids', () => {
    expect(unitFromFieldUnit('  VelocityKMH  ')).toBe('km/h');
  });

  it('trims the suffix text and the whitespace after the colon', () => {
    expect(unitFromFieldUnit('suffix:   kn  ')).toBe('kn');
    expect(unitFromFieldUnit('  Suffix: km/h')).toBe('km/h');
  });

  it('requires the suffix prefix at the start and the whole text to be one line', () => {
    expect(unitFromFieldUnit('xsuffix: kn')).toBeUndefined();
    expect(unitFromFieldUnit('suffix: kn\nmore')).toBeUndefined();
  });

  it('does not map unknown suffixes or non-string units', () => {
    expect(unitFromFieldUnit('suffix: furlongs')).toBeUndefined();
    expect(unitFromFieldUnit(5)).toBeUndefined();
  });
});

describe('isVelocityUnitId', () => {
  it('ignores case and surrounding whitespace', () => {
    expect(isVelocityUnitId('  VelocityMS ')).toBe(true);
    expect(isVelocityUnitId('lengthm')).toBe(false);
    expect(isVelocityUnitId(undefined)).toBe(false);
  });
});

describe('msToBeaufort boundaries', () => {
  it('assigns a speed on the numerical boundary to the upper class', () => {
    expect(msToBeaufort(BEAUFORT_UPPER_MS[0] - 1e-9)).toBe(1);
    expect(msToBeaufort(BEAUFORT_UPPER_MS[0] - 1e-6)).toBe(0);
  });
});

describe('resolveInputUnit precedence', () => {
  it('uses the field unit when the option is auto', () => {
    expect(resolveInputUnit('auto', 'velocitykmh')).toEqual({ unit: 'km/h' });
  });

  it('prefers an explicit option over the field unit', () => {
    expect(resolveInputUnit('mph', 'velocitykmh')).toEqual({ unit: 'mph' });
  });

  it('falls back to the field unit for unknown options', () => {
    expect(resolveInputUnit('bogus' as never, 'velocityknot')).toEqual({ unit: 'kn' });
  });

  it('assumes m/s with a note when nothing is known', () => {
    const r = resolveInputUnit(undefined, undefined);
    expect(r.unit).toBe('m/s');
    expect(r.note).toContain('The speed field has no unit');
  });
});

describe('number formatting', () => {
  it.each([
    [10, 1, '10'],
    [1.05, 2, '1.05'],
    [1.25, 3, '1.25'],
    [1.5, 3, '1.5'],
    [100, 2, '100'],
    [0.5, 1, '0.5'],
    [2.0, 0, '2'],
  ])('formats %p with %p digits as %p', (value, digits, expected) => {
    expect(formatNumber(value, digits)).toBe(expected);
  });

  it('formats non-finite numbers as a dash', () => {
    expect(formatNumber(NaN)).toBe('–');
  });
});

describe('formatSpeed precision', () => {
  it('keeps one decimal for m/s regardless of magnitude', () => {
    expect(formatSpeed(12.34, 'm/s')).toBe('12.3 m/s');
  });

  it('keeps one decimal below ten and none above in other units', () => {
    expect(formatSpeed(2.5 * MS_PER_UNIT['km/h'], 'km/h')).toBe('2.5 km/h');
    expect(formatSpeed(12.4 * MS_PER_UNIT['km/h'], 'km/h')).toBe('12 km/h');
  });

  it('formats non-finite speeds as a dash and Beaufort as a class', () => {
    expect(formatSpeed(NaN, 'km/h')).toBe('–');
    expect(formatSpeed(5, 'bft')).toBe('Bft 3');
  });
});

describe('formatCalmThreshold precision', () => {
  it('uses two decimals in m/s', () => {
    expect(formatCalmThreshold(0.5, 'm/s')).toBe('< 0.5 m/s');
    expect(formatCalmThreshold(0.25, 'm/s')).toBe('< 0.25 m/s');
  });

  it('uses one decimal below ten and none from ten upwards', () => {
    expect(formatCalmThreshold(9 * MS_PER_UNIT['km/h'], 'km/h')).toBe('< 9.0 km/h');
    expect(formatCalmThreshold(10 * MS_PER_UNIT['km/h'], 'km/h')).toBe('< 10 km/h');
  });

  it('reports Beaufort zero', () => {
    expect(formatCalmThreshold(0.3, 'bft')).toBe('Bft 0');
  });
});

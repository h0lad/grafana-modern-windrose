import {
  applyConvention,
  compassName,
  normalizeDirection,
  parseNumeric,
  sectorCenter,
  sectorIndex,
  sectorName,
  sectorRange,
  sectorRangeLabel,
} from '../../../src/model/direction';

describe('parseNumeric', () => {
  it.each([
    [5, 5],
    [0, 0],
    ['12.5', 12.5],
    [' 7 ', 7],
    ['1e2', 100],
  ])('parses %p', (v, e) => expect(parseNumeric(v)).toBe(e));
  it.each([NaN, Infinity, -Infinity, null, undefined, '', ' ', 'N', 'abc', {}, [], true, '12abc'])('rejects %p', (v) =>
    expect(parseNumeric(v)).toBeUndefined()
  );
});

describe('normalizeDirection', () => {
  it.each([
    [0, 0],
    [360, 0],
    [-0, 0],
    [720, 0],
    [-90, 270],
    [450, 90],
    [-360, 0],
    [359.9, 359.9],
  ])('%p -> %p', (d, e) => expect(normalizeDirection(d)).toBe(e));
  it('never returns -0 or 360', () => {
    expect(Object.is(normalizeDirection(-0), 0)).toBe(true);
    expect(normalizeDirection(-1e-15)).toBeLessThan(360);
  });
});

describe('applyConvention', () => {
  it('from keeps, to adds 180', () => {
    expect(applyConvention(10, 'from')).toBe(10);
    expect(applyConvention(10, 'to')).toBe(190);
    expect(applyConvention(270, 'to')).toBe(90);
  });
});

describe('sectorIndex (centered sectors)', () => {
  it.each([
    [348.75, 16, 0],
    [350, 16, 0],
    [0, 16, 0],
    [11.24, 16, 0],
    [11.25, 16, 1],
    [33.74, 16, 1],
    [33.75, 16, 2],
    [348.74, 16, 15],
    [359.99, 16, 0],
    [45, 8, 1],
    [22.5, 8, 1],
    [22.49, 8, 0],
    [315, 4, 0],
    [44.99, 4, 0],
    [45, 4, 1],
    [224.99, 4, 2],
    [225, 4, 3],
    [14.99, 12, 0],
    [15, 12, 1],
    [345, 12, 0],
    [4.99, 36, 0],
    [5, 36, 1],
    [355, 36, 0],
    [354.99, 36, 35],
  ])('%p deg with %p sectors -> %p', (deg, n, i) => expect(sectorIndex(deg, n)).toBe(i));

  it('handles the normalised conventions at the wrap', () => {
    for (const d of [360, -0, 720]) {
      expect(sectorIndex(normalizeDirection(d), 16)).toBe(0);
    }
    expect(sectorIndex(normalizeDirection(-90), 16)).toBe(12);
  });

  it('assigns every degree to exactly one valid sector', () => {
    for (const n of [4, 8, 12, 16, 36]) {
      for (let d = 0; d < 360; d += 0.25) {
        const i = sectorIndex(d, n);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(n);
      }
    }
  });
});

describe('sector geometry and names', () => {
  it('range of N with 16 sectors', () => {
    expect(sectorRange(0, 16)).toEqual([348.75, 11.25]);
    expect(sectorRangeLabel(0, 16)).toBe('348.75°–11.25°');
    expect(sectorRangeLabel(1, 16)).toBe('11.25°–33.75°');
  });
  it('center', () => expect(sectorCenter(4, 16)).toBe(90));
  it('English and German compass names', () => {
    expect(sectorName(1, 16, 'en')).toBe('NNE');
    expect(sectorName(1, 16, 'de')).toBe('NNO');
    expect(sectorName(2, 16, 'de')).toBe('NO');
    expect(sectorName(3, 16, 'de')).toBe('ONO');
    expect(sectorName(4, 16, 'de')).toBe('O');
    expect(sectorName(12, 16, 'de')).toBe('W');
    expect(sectorName(1, 8, 'en')).toBe('NE');
    expect(sectorName(1, 4, 'de')).toBe('O');
    expect(sectorName(1, 12, 'en')).toBe('30°');
    expect(sectorName(1, 36, 'en')).toBe('10°');
    expect(compassName(-1, 'en')).toBe('NNW');
  });
});

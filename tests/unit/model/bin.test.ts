import type { BinParams } from '../../../src/model/bin';
import { bin } from '../../../src/model/bin';
import { buildClasses } from '../../../src/model/classes';
import type { Series } from '../../../src/model/extract';

const makeSeries = (speed: number[], dir: number[], time?: number[]): Series => ({
  name: 's',
  speedMs: Float64Array.from(speed),
  dir: Float64Array.from(dir),
  time: time ? Float64Array.from(time) : undefined,
  unit: 'm/s',
});

const beaufort = buildClasses(
  {
    classMode: 'beaufort',
    customBreaks: '',
    classStep: 2,
    classCount: 6,
    calmThreshold: 0.5,
    calmDisplay: 'center',
  },
  'm/s'
);
const params = (over: Partial<BinParams> = {}): BinParams => ({
  sectors: 16,
  convention: 'from',
  calmThreshold: 0.5,
  calmDisplay: 'center',
  classes: beaufort.classes,
  ...over,
});

describe('bin', () => {
  it('assigns exact Beaufort bounds to the upper class', () => {
    const r = bin([makeSeries([3.4, 3.39], [0, 0])], undefined, params());
    expect(r.matrix[1]).toBe(1);
    expect(r.matrix[0]).toBe(1);
    expect(r.counts.sectored).toBe(2);
  });

  it('keeps all seven classes even when most are empty', () => {
    const r = bin([makeSeries([2, 9], [0, 90])], undefined, params());
    expect(r.classes).toHaveLength(7);
    expect(r.matrix).toHaveLength(16 * 7);
    expect(r.matrix[0]).toBe(1);
    expect(r.matrix[4 * 7 + 3]).toBe(1);
    expect(r.sectorTotals[0]).toBe(1);
    expect(r.sectorTotals[4]).toBe(1);
  });

  it('has an empty denominator when only calms exist', () => {
    const r = bin([makeSeries([0.1, 0.2], [0, 0])], undefined, params());
    expect(r.counts.calm).toBe(2);
    expect(r.calmWeight).toBe(2);
    expect(r.sectoredWeight).toBe(0);
  });

  it('counts calms regardless of direction without assigning them to a sector', () => {
    const r = bin([makeSeries([0.2, 0.2, 0.2, 5], [NaN, 90, NaN, 90])], undefined, params());
    expect(r.counts.calm).toBe(3);
    expect(r.counts.missingDirection).toBe(0);
    expect(r.counts.sectored).toBe(1);
    expect(r.sectorTotals.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it('treats a speed equal to the calm threshold as not calm', () => {
    const r = bin([makeSeries([0.5, 0.4999], [0, 0])], undefined, params());
    expect(r.counts.calm).toBe(1);
    expect(r.counts.sectored).toBe(1);
  });

  it('includes calms in the denominator in center mode and excludes them in exclude mode', () => {
    const data = [makeSeries([0.1, 0.1, 5, 5], [0, 0, 0, 0])];
    expect(bin(data, undefined, params()).denominator).toBe(4);
    const excluded = bin(data, undefined, params({ calmDisplay: 'exclude' }));
    expect(excluded.denominator).toBe(2);
    expect(excluded.calmWeight).toBe(2);
  });

  it('counts missing direction and keeps it out of sectors and denominator', () => {
    const r = bin([makeSeries([5, 5, 5], [0, NaN, NaN])], undefined, params());
    expect(r.counts.missingDirection).toBe(2);
    expect(r.counts.valid).toBe(3);
    expect(r.denominator).toBe(1);
  });

  it('rejects negative, NaN, infinite and implausible speeds', () => {
    const r = bin([makeSeries([-1, NaN, Infinity, 150.01, 1e9, 150, 5], [0, 0, 0, 0, 0, 0, 0])], undefined, params());
    expect(r.counts.invalidSpeed).toBe(5);
    expect(r.counts.valid).toBe(2);
    expect(r.counts.rows).toBe(7);
    expect(r.maxSpeedMs).toBe(150);
  });

  it('applies the direction convention', () => {
    const from = bin([makeSeries([5], [0])], undefined, params());
    const to = bin([makeSeries([5], [0])], undefined, params({ convention: 'to' }));
    expect(from.sectorTotals[0]).toBe(1);
    expect(to.sectorTotals[8]).toBe(1);
  });

  it('applies sample weights', () => {
    const r = bin([makeSeries([5, 5], [0, 90])], [Float64Array.from([3, 1])], params());
    expect(r.sectorTotals[0]).toBe(3);
    expect(r.sectorTotals[4]).toBe(1);
    expect(r.denominator).toBe(4);
    expect(r.speedSum / r.speedWeight).toBe(5);
  });

  it('combines multiple series and tolerates mismatched array lengths', () => {
    const ragged: Series = { ...makeSeries([5, 5], [0]), dir: Float64Array.from([0]) };
    const r = bin([makeSeries([5], [0]), ragged], undefined, params());
    expect(r.counts.rows).toBe(2);
  });

  it('works without classes', () => {
    const r = bin([makeSeries([5], [0])], undefined, params({ classes: [] }));
    expect(r.counts.sectored).toBe(1);
  });

  it('handles empty input', () => {
    const r = bin([], undefined, params());
    expect(r.denominator).toBe(0);
    expect(Number.isNaN(r.maxSpeedMs)).toBe(true);
  });
});

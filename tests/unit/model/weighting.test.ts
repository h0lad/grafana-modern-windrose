import { computeWeights, timeWeights } from '../../../src/model/weighting';

const t = (a: number[]) => Float64Array.from(a);

describe('timeWeights', () => {
  it('weights by duration to the next sample, last gets the median interval', () => {
    expect(Array.from(timeWeights(t([0, 10, 20])))).toEqual([10, 10, 10]);
    expect(Array.from(timeWeights(t([0, 10, 30])))).toEqual([10, 20, 15]);
  });

  it('caps gaps at 3 x median by default', () => {
    const w = timeWeights(t([0, 10, 20, 30, 1030]));
    expect(Array.from(w)).toEqual([10, 10, 10, 30, 10]);
  });

  it('honours an explicit max gap', () => {
    const w = timeWeights(t([0, 10, 20, 30, 1030]), 15);
    expect(w[3]).toBe(15);
    expect(w[0]).toBe(10);
  });

  it('invalid explicit max gap falls back to auto', () => {
    expect(timeWeights(t([0, 10, 20, 30, 1030]), -5)[3]).toBe(30);
    expect(timeWeights(t([0, 10, 20, 30, 1030]), NaN)[3]).toBe(30);
  });

  it('handles unsorted input', () => {
    const w = timeWeights(t([20, 0, 10]));
    expect(Array.from(w)).toEqual([10, 10, 10]);
  });

  it('duplicate timestamps share the duration', () => {
    const w = timeWeights(t([0, 0, 10, 20]));
    expect(Array.from(w)).toEqual([5, 5, 10, 10]);
  });

  it('samples without time get the median interval', () => {
    const w = timeWeights(t([0, NaN, 10, 20]));
    expect(Array.from(w)).toEqual([10, 10, 10, 10]);
  });

  it('single sample or single distinct time gives unit weights', () => {
    expect(Array.from(timeWeights(t([5])))).toEqual([1]);
    expect(Array.from(timeWeights(t([5, 5])))).toEqual([1, 1]);
    expect(Array.from(timeWeights(t([])))).toEqual([]);
  });
});

describe('computeWeights', () => {
  it('samples mode returns nothing', () => expect(computeWeights([t([0, 1])], 'samples')).toEqual({}));
  it('time mode computes per series', () => {
    const r = computeWeights([t([0, 10]), t([0, 5])], 'time');
    expect(r.weights).toHaveLength(2);
    expect(Array.from(r.weights![1])).toEqual([5, 5]);
  });
  it('falls back with note when a series has no time', () => {
    const r = computeWeights([t([0, 10]), undefined], 'time');
    expect(r.weights).toBeUndefined();
    expect(r.note).toMatch(/needs a time field/);
    expect(computeWeights([], 'time').note).toMatch(/needs a time field/);
  });
  it('max gap is in seconds', () => {
    const r = computeWeights([t([0, 10_000, 20_000, 30_000, 1_030_000])], 'time', 15);
    expect(r.weights![0][3]).toBe(15_000);
  });
});

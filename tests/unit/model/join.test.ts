import type { JoinSide } from '../../../src/model/join';
import { joinSides, medianInterval } from '../../../src/model/join';

const side = (time?: number[], keys: Record<string, unknown[]> = {}, length?: number): JoinSide => ({
  length: length ?? time?.length ?? Object.values(keys)[0]?.length ?? 0,
  time: time ? Float64Array.from(time) : undefined,
  keys: new Map(Object.entries(keys)),
});

describe('medianInterval', () => {
  it('median of diffs', () => expect(medianInterval(Float64Array.from([0, 10, 20, 50]))).toBe(10));
  it('even count averages', () => expect(medianInterval(Float64Array.from([0, 10, 30]))).toBe(15));
  it('ignores unsorted/duplicates/NaN', () => expect(medianInterval(Float64Array.from([20, 0, NaN, 10, 10]))).toBe(10));
  it('undefined for < 2 distinct', () => {
    expect(medianInterval(Float64Array.from([5, 5]))).toBeUndefined();
    expect(medianInterval(undefined)).toBeUndefined();
  });
});

describe('joinSides', () => {
  it('exact time match', () => {
    const r = joinSides(side([0, 10, 20]), side([20, 0, 10]));
    expect(r.method).toBe('time');
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([1, 2, 0]);
    expect(r.unjoined).toBe(0);
  });

  it('nearest neighbour within half the median interval', () => {
    const r = joinSides(side([0, 10_000, 20_000]), side([1_000, 11_000, 24_000]));

    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([0, 1, 2]);
    expect(r.toleranceMs).toBe(5750);
  });

  it('drops samples beyond tolerance', () => {
    const r = joinSides(side([0, 10_000, 20_000]), side([0, 10_000, 28_000]));
    expect(r.a).toEqual([0, 1]);
    expect(r.unjoined).toBe(1);
  });

  it('prefers exact match over a nearer-looking neighbour and handles duplicate timestamps', () => {
    const r = joinSides(side([0, 0, 10]), side([0, 0, 10]));
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([0, 1, 2]);
  });

  it('no overlap yields a warning', () => {
    const r = joinSides(side([0, 10]), side([1_000_000, 1_000_010]));
    expect(r.a).toEqual([]);
    expect(r.warnings[0]).toMatch(/could not be joined/);
  });

  it('single sample each joins exactly only', () => {
    expect(joinSides(side([5]), side([5])).a).toEqual([0]);
    expect(joinSides(side([5]), side([6])).a).toEqual([]);
  });

  it('NaN times never join', () => {
    const r = joinSides(side([NaN, 10]), side([NaN, 10]));
    expect(r.a).toEqual([1]);
    expect(r.unjoined).toBe(1);
  });

  it('joins on a shared key field', () => {
    const r = joinSides(side(undefined, { h: ['a', 'b', 'c'] }), side(undefined, { h: ['c', 'a', 'x'] }));
    expect(r.method).toBe('key');
    expect(r.keyNames).toEqual(['h']);
    expect(r.a).toEqual([0, 2]);
    expect(r.b).toEqual([1, 0]);
    expect(r.unjoined).toBe(1);
  });

  it('repeated keys pair in order', () => {
    const r = joinSides(side(undefined, { h: [1, 1, 2] }), side(undefined, { h: [1, 2, 1] }));
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([0, 2, 1]);
  });

  it('key plus time joins inside key groups', () => {
    const r = joinSides(side([0, 10, 0], { k: ['a', 'a', 'b'] }), side([10, 0, 0], { k: ['a', 'a', 'b'] }));
    expect(r.method).toBe('key');
    expect(r.b).toEqual([1, 0, 2]);
  });

  it('falls back to row position, truncating mismatched lengths with a warning', () => {
    const r = joinSides(side(undefined, {}, 4), side(undefined, {}, 3));
    expect(r.method).toBe('position');
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.unjoined).toBe(1);
    expect(r.warnings[0]).toMatch(/different lengths/);
    const eq = joinSides(side(undefined, {}, 2), side(undefined, {}, 2));
    expect(eq.warnings).toEqual([]);
  });
});

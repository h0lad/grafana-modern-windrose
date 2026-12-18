import type { JoinSide } from '../../../src/model/join';
import { joinSides, medianInterval } from '../../../src/model/join';

const side = (length: number, time?: number[], keys: Record<string, unknown[]> = {}): JoinSide => ({
  length,
  time: time ? Float64Array.from(time) : undefined,
  keys: new Map(Object.entries(keys)),
});

describe('medianInterval ordering and filtering', () => {
  it('sorts unsorted timestamps before computing intervals', () => {
    expect(medianInterval([30, 0, 10, 20])).toBe(10);
    expect(medianInterval([60, 0, 40, 10])).toBe(20);
  });

  it('sorts the intervals before picking the middle one', () => {
    expect(medianInterval([0, 10, 40, 60])).toBe(20);
    expect(medianInterval([0, 30, 40, 50, 60])).toBe(10);
  });

  it('averages the two middle intervals for an even count', () => {
    expect(medianInterval([0, 10, 30])).toBe(15);
  });

  it('ignores non-finite timestamps', () => {
    expect(medianInterval([0, NaN, 10, Infinity])).toBe(10);
  });

  it('is undefined without time, without intervals or with duplicates only', () => {
    expect(medianInterval(undefined)).toBeUndefined();
    expect(medianInterval([5])).toBeUndefined();
    expect(medianInterval([5, 5])).toBeUndefined();
  });
});

describe('time joining', () => {
  it('joins unsorted samples to the nearest timestamp within half the interval', () => {
    const r = joinSides(side(3, [0, 100, 200]), side(3, [200, 3, 98]));
    expect(r.method).toBe('time');
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([1, 2, 0]);
    expect(r.unjoined).toBe(0);
  });

  it('skips non-finite timestamps on the direction side', () => {
    const r = joinSides(side(3, [5, 105, 205]), side(4, [0, NaN, 100, 200]));
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([0, 2, 3]);
    expect(r.unjoined).toBe(0);
  });

  it('counts speed samples with non-finite timestamps as unjoined', () => {
    const r = joinSides(side(3, [0, NaN, 100]), side(3, [0, 50, 100]));
    expect(r.a).toEqual([0, 2]);
    expect(r.b).toEqual([0, 2]);
    expect(r.unjoined).toBe(1);
  });

  it('prefers the earlier neighbour for an equidistant sample', () => {
    const r = joinSides(side(2, [50, 150]), side(2, [0, 100]));
    expect(r.b).toEqual([0, 1]);
    expect(r.toleranceMs).toBe(50);
  });

  it('picks the nearer later neighbour', () => {
    const r = joinSides(side(2, [0, 80]), side(2, [0, 100]));
    expect(r.a).toEqual([0, 1]);
    expect(r.b).toEqual([0, 1]);
  });

  it('joins samples before the first and after the last direction timestamp', () => {
    const near = joinSides(side(2, [-40, 240]), side(3, [0, 100, 200]));
    expect(near.a).toEqual([0, 1]);
    expect(near.b).toEqual([0, 2]);
  });

  it('assigns duplicate timestamps one-to-one and drops the surplus', () => {
    const r = joinSides(side(3, [0, 0, 0]), side(2, [0, 0]));
    expect(r.a).toEqual([0, 1]);
    expect(r.b).toEqual([0, 1]);
    expect(r.unjoined).toBe(1);
  });

  it('does not match inexact timestamps without a tolerance', () => {
    const r = joinSides(side(1, [5]), side(1, [0]));
    expect(r.a).toEqual([]);
    expect(r.unjoined).toBe(1);
    expect(r.toleranceMs).toBe(0);
    expect(r.warnings).toEqual([
      'The speed and direction frames could not be joined because no timestamps or keys match.',
    ]);
  });

  it('counts every unmatched sample when the direction side has no usable timestamp', () => {
    const r = joinSides(side(3, [0, 10, 20]), side(2, [NaN, NaN]));
    expect(r.a).toEqual([]);
    expect(r.unjoined).toBe(3);
  });

  it('uses the larger of both median intervals for the tolerance', () => {
    expect(joinSides(side(3, [0, 10, 20]), side(1, [0])).toleranceMs).toBe(5);
    expect(joinSides(side(1, [0]), side(3, [0, 10, 20])).toleranceMs).toBe(5);
    expect(joinSides(side(3, [0, 10, 20]), side(3, [0, 40, 80])).toleranceMs).toBe(20);
  });
});

describe('key joining', () => {
  it('joins only on keys present on both sides', () => {
    const r = joinSides(side(2, undefined, { id: ['a', 'b'], extra: [1, 2] }), side(2, undefined, { id: ['b', 'a'] }));
    expect(r.method).toBe('key');
    expect(r.keyNames).toEqual(['id']);
    expect(r.a).toEqual([0, 1]);
    expect(r.b).toEqual([1, 0]);
  });

  it('distinguishes composite keys that concatenate to the same text', () => {
    const r = joinSides(side(1, undefined, { a: ['1'], b: ['11'] }), side(1, undefined, { a: ['11'], b: ['1'] }));
    expect(r.a).toEqual([]);
    expect(r.unjoined).toBe(1);
  });

  it('does not invent a match for an out-of-range direction row', () => {
    const r = joinSides(side(1, undefined, { id: ['undefined'] }), side(1, undefined, { id: ['x'] }));
    expect(r.a).toEqual([]);
    expect(r.b).toEqual([]);
    expect(r.unjoined).toBe(1);
  });

  it('pairs rows within a key group by position and counts the surplus', () => {
    const r = joinSides(side(4, undefined, { id: ['x', 'y', 'x', 'x'] }), side(3, undefined, { id: ['x', 'y', 'x'] }));
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([0, 1, 2]);
    expect(r.unjoined).toBe(1);
  });

  it('returns pairs ordered by speed row even when key groups interleave', () => {
    const r = joinSides(side(3, undefined, { id: ['x', 'y', 'x'] }), side(3, undefined, { id: ['y', 'x', 'x'] }));
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([1, 0, 2]);
  });

  it('joins by time inside each key group and sums the unjoined counts', () => {
    const r = joinSides(
      side(4, [0, 100, 0, 1000], { id: ['x', 'x', 'y', 'y'] }),
      side(3, [100, 0, 0], { id: ['x', 'x', 'y'] })
    );
    expect(r.method).toBe('key');
    expect(r.a).toEqual([0, 1, 2]);
    expect(r.b).toEqual([1, 0, 2]);
    expect(r.unjoined).toBe(1);
  });

  it('counts speed rows whose key is missing on the direction side', () => {
    const r = joinSides(side(2, undefined, { id: ['a', 'zzz'] }), side(1, undefined, { id: ['a'] }));
    expect(r.a).toEqual([0]);
    expect(r.unjoined).toBe(1);
  });
});

describe('position joining', () => {
  it('reports the method and a length warning', () => {
    const r = joinSides(side(3), side(2));
    expect(r.method).toBe('position');
    expect(r.unjoined).toBe(1);
    expect(r.warnings).toHaveLength(1);
  });

  it('joins an empty speed side without warnings', () => {
    const r = joinSides(side(0), side(2));
    expect(r.a).toEqual([]);
    expect(r.unjoined).toBe(0);
    expect(r.warnings).not.toContain(
      'Speed and direction frames could not be joined (no matching time stamps or keys).'
    );
  });
});

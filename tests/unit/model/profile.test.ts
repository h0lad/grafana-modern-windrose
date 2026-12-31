import { windProfile } from '../../../src/model/profile';
import { timeWeights } from '../../../src/model/weighting';
import { DEFAULT_OPTIONS } from '../../../src/types';
import type { Series } from '../../../src/model/extract';
import { sectorRadius } from '../../../src/components/Rose';

function samples(times: number[], directions = times.map(() => 180), speeds = times.map(() => 4)): Series {
  return {
    name: 'wind',
    unit: 'm/s',
    time: Float64Array.from(times),
    dir: Float64Array.from(directions),
    speedMs: Float64Array.from(speeds),
  };
}

const range = { from: 0, to: 12000 };
const options = DEFAULT_OPTIONS;

it('separates a short burst from a full window and unions overlapping stations', () => {
  const a = samples([1000, 0, 2000, 2000]);
  const b = samples([2000, 3000, 4000]);
  expect(windProfile([a, a, b], options, undefined, range)).toMatchObject({
    coverage: 500 / 12,
    ageMs: 8000,
    usable: 11,
  });
  expect(windProfile([a], options, undefined, range).coverage).toBe(25);
});

it('does not fill outages or use invalid values as observations', () => {
  const a = samples([0, 1000, 2000, 3000, 11000, 12000], [NaN, NaN, 90, 90, 0, 90], [0, 2, NaN, 151, 3, 2]);
  expect(windProfile([a], options, undefined, range)).toMatchObject({
    usable: 3,
    coverage: 200 / 12,
    ageMs: 0,
    meanDirection: 45,
  });
  expect(windProfile([a], { ...options, weighting: 'time', maxGap: 0.5 }, undefined, range).coverage).toBeCloseTo(
    100 / 12
  );
});

it('withholds coverage when timing or cadence cannot be inferred', () => {
  for (const sample of [
    samples([1]),
    samples([0, 0, 0]),
    samples([0, 10000]),
    { ...samples([1, 2, 3]), time: undefined },
  ]) {
    expect(windProfile([sample], options, undefined, range).coverage).toBeUndefined();
  }
  expect(windProfile([samples([1, 2, 3])], options, undefined, { from: 1, to: 1 }).coverage).toBeUndefined();
});

it('wraps north, reverses convention and suppresses cancelling bearings', () => {
  const north = samples([0, 1], [359, 1]);
  expect(windProfile([north], options).meanDirection).toBeCloseTo(0);
  expect(windProfile([north], { ...options, directionConvention: 'to' }).meanDirection).toBeCloseTo(180);
  const opposed = samples([0, 1], [90, 270]);
  expect(windProfile([opposed], options).meanDirection).toBeUndefined();
  expect(windProfile([opposed], options, [Float64Array.of(3, 1)]).concentration).toBeCloseTo(0.5);
  const sw = windProfile([samples([1, 2], [180, 225])], options);
  expect(sw.meanDirection).toBeCloseTo(202.5);
  expect(sw.deviation).toBeCloseTo(22.8, 1);
});

it('clips intervals at the end even with shuffled duplicates and invalid timestamps', () => {
  expect([...timeWeights(Float64Array.of(2000, 1000, 0, 1000, NaN), undefined, 1500)]).toEqual([0, 250, 1000, 250, 0]);
  expect([...timeWeights(Float64Array.of(0, 0), undefined, 100)]).toEqual([0, 0]);
  expect([...timeWeights(Float64Array.of(0, 1000, 2000), undefined, 2100)]).toEqual([1000, 1000, 100]);
});

it('preserves annular areas including the centre cutout and clips overflow', () => {
  for (const inner of [0, 20, 50]) {
    for (let i = 0; i < 80; i++) {
      const radius = sectorRadius(i, 80, inner, 100, 'area');
      expect((radius ** 2 - inner ** 2) / (10000 - inner ** 2)).toBeCloseTo(i / 80, 10);
    }
    expect(sectorRadius(91, 80, inner, 100, 'area')).toBe(100);
    expect(sectorRadius(40, 80, inner, 100, 'linear')).toBe((inner + 100) / 2);
  }
});

it('checks 500 seeded combinations of loss, duplicates, corruption and station overlap against a slot oracle', () => {
  let seed = 87341;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let trial = 0; trial < 500; trial++) {
    const covered = new Set<number>();
    const stations = Array.from({ length: 3 }, () => {
      const rows: number[][] = [];
      for (let t = 0; t < 72; t++) {
        if (t > 2 && random() < 0.3) {
          continue;
        }
        const n = random() < 0.3 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const speed = random() < 0.4 ? NaN : 3;
          const dir = random() < 0.4 ? NaN : 225;
          if (Number.isFinite(speed + dir)) {
            covered.add(t);
          }
          rows.unshift([t * 1000, dir, speed]);
        }
      }
      return samples(
        rows.map((r) => r[0]),
        rows.map((r) => r[1]),
        rows.map((r) => r[2])
      );
    });
    const result = windProfile(stations, { ...options, weighting: 'time', maxGap: 1 }, undefined, {
      from: 0,
      to: 72000,
    });
    expect(result.coverage).toBeCloseTo((100 * covered.size) / 72, 9);
  }
});

it('uses nominal cadence when time weighting has no explicit gap limit', () => {
  expect(windProfile([samples([0, 1000, 2000])], { ...options, weighting: 'time' }, undefined, range).coverage).toBe(
    25
  );
});

it('ignores malformed gusts, preserves calm and interpolates sample quartiles', () => {
  const wind = { ...samples([1, 2, 3, 4, 5, 6, 7]), gustMs: Float64Array.of(0, NaN, 151, 5, 10, 15, -2) };
  const result = windProfile([wind], options);
  expect(result.gusts).toEqual({ count: 4, min: 0, lower: 3.75, median: 7.5, upper: 11.25, max: 15 });
  expect(result.meanDirection).toBe(180);
});

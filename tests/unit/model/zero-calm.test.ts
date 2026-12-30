import { dir, frame, speed, time } from '../../fixtures/frames';
import { statisticLines } from '../../../src/model/describe';
import { analyze } from '../../../src/model/pipeline';

const range = { from: 0, to: 1_200_000 };
const input = (speeds: unknown[], directions: unknown[]) => [
  frame([time([1_000_000, 1_100_000, 1_200_000]), speed(speeds, 'velocityms'), dir(directions)]),
];

it.each([0, 90, 180, null])('keeps zero-speed samples calm at zero threshold with direction %p', (direction) => {
  const a = analyze(input([0, 0, 0], [direction, direction, direction]), { calmThreshold: 0 }, undefined, range);
  expect(a.status).toBe('ok');
  expect(a.bin?.counts).toMatchObject({ calm: 3, sectored: 0, missingDirection: 0, invalidSpeed: 0 });
  expect(a.calmPct).toBe(100);
  expect(Array.from(a.sectorPct).every((p) => p === 0)).toBe(true);
  expect(a.statistics?.recent).toMatchObject({ state: 'calm', meanMs: 0 });
  expect(a.statistics?.recent?.direction).toBeUndefined();
  const lines = statisticLines(a, 'en').join('\n');
  expect(lines).not.toContain('from ');
  expect(lines).not.toContain('< 0 m/s');
  expect(lines).toContain('Calm');
});

it('excludes genuine zero calms from directional percentages when requested', () => {
  const a = analyze(input([0, 0, 1], [0, 180, 90]), { calmThreshold: 0, calmDisplay: 'exclude' }, undefined, range);
  expect(a.bin?.counts).toMatchObject({ calm: 2, sectored: 1 });
  expect(a.bin?.denominator).toBe(1);
  expect(a.sectorPct[4]).toBe(100);
  expect(a.statistics?.recent).toMatchObject({ state: 'prevailing', direction: 90 });
});

it('does not turn missing speed into calm or suppress positive speed at zero threshold', () => {
  const a = analyze(input([null, 0, 0.001], [90, null, 90]), { calmThreshold: 0 }, undefined, range);
  expect(a.bin?.counts).toMatchObject({ invalidSpeed: 1, calm: 1, sectored: 1, missingDirection: 0 });
  expect(a.statistics?.recent).toMatchObject({ state: 'prevailing', direction: 90 });
});

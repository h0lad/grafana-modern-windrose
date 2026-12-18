import type { Box, LabelLayoutInput } from '../../../src/model/labels';
import {
  MIN_RING_LABEL_RADIUS,
  boxIntersectsCircle,
  chooseRingAngle,
  boxesOverlap,
  layoutLabels,
  minimumGap,
  ringAngleFor,
} from '../../../src/model/labels';
import { radialScale } from '../../../src/model/ticks';

const RADII = [40, 60, 90, 140, 220, 400];
const RING_COUNTS = [3, 4, 5, 6];
const FONT_SIZES = [9, 12, 13];

function inputFor(radius: number, ringCount: number, fontPx: number): LabelLayoutInput {
  const inner = radius * 0.17;
  const rings = Array.from({ length: ringCount }, (_, i) => ({
    value: (i + 1) * 10,
    radius: inner + ((radius - inner) * (i + 1)) / ringCount,
  }));
  return { radius, innerRadius: inner, fontPx, rings, language: 'en' };
}

describe('box helpers', () => {
  const box = (x: number, y: number, width = 10, height = 10): Box => ({ x, y, width, height });

  it('detects overlap including a gap', () => {
    expect(boxesOverlap(box(0, 0), box(9, 0), 0)).toBe(true);
    expect(boxesOverlap(box(0, 0), box(10, 0), 0)).toBe(false);
    expect(boxesOverlap(box(0, 0), box(11, 0), 2)).toBe(true);
    expect(boxesOverlap(box(0, 0), box(0, 9), 0)).toBe(true);
    expect(boxesOverlap(box(0, 0), box(20, 20), 0)).toBe(false);
  });

  it('detects boxes intersecting a circle around the origin', () => {
    expect(boxIntersectsCircle(box(0, 0), 3)).toBe(true);
    expect(boxIntersectsCircle(box(20, 0), 3)).toBe(false);
    expect(boxIntersectsCircle(box(20, 0), 16)).toBe(true);
    expect(boxIntersectsCircle(box(0, -20), 16)).toBe(true);
    expect(boxIntersectsCircle(box(0, -20), 14)).toBe(false);
  });
});

describe('ringAngleFor', () => {
  it.each([
    [16, 78.75],
    [8, 67.5],
    [4, 45],
  ])('puts ring labels between two compass labels for %p labels', (count, angle) => {
    expect(ringAngleFor(count)).toBe(angle);
  });
});

describe('layoutLabels', () => {
  it.each(RADII.flatMap((r) => RING_COUNTS.flatMap((c) => FONT_SIZES.map((f) => [r, c, f]))))(
    'has no overlapping labels at radius %p with %p rings and font %p',
    (radius, ringCount, fontPx) => {
      const input = inputFor(radius, ringCount, fontPx);
      const layout = layoutLabels(input);
      const gap = minimumGap(fontPx);
      const compassBoxes = layout.compass.map((c) => c.box);
      compassBoxes.forEach((a, i) =>
        compassBoxes.slice(i + 1).forEach((b) => expect(boxesOverlap(a, b, gap)).toBe(false))
      );
      layout.rings.forEach((ring, i) => {
        layout.rings.slice(i + 1).forEach((other) => expect(boxesOverlap(ring.box, other.box, gap)).toBe(false));
        compassBoxes.forEach((compassBox) => expect(boxesOverlap(ring.box, compassBox, gap)).toBe(false));
        expect(boxIntersectsCircle(ring.box, input.innerRadius + gap)).toBe(false);
      });
    }
  );

  it.each(RADII.filter((r) => r >= 60).flatMap((r) => RING_COUNTS.map((c) => [r, c])))(
    'always keeps the outermost ring label at radius %p with %p rings',
    (radius, ringCount) => {
      const input = inputFor(radius, ringCount, 12);
      const layout = layoutLabels(input);
      const outermost = input.rings[input.rings.length - 1];
      expect(layout.rings[0].text).toBe(`${outermost.value} %`);
    }
  );

  it('thins out ring labels on small plots and keeps all on large plots', () => {
    expect(layoutLabels(inputFor(90, 5, 12)).rings.length).toBeLessThan(5);
    expect(layoutLabels(inputFor(400, 5, 12)).rings).toHaveLength(5);
  });

  it('omits ring labels below the minimum radius', () => {
    expect(layoutLabels(inputFor(MIN_RING_LABEL_RADIUS - 1, 4, 12)).rings).toEqual([]);
  });

  it('thins compass labels from 16 to 8 to 4 as the plot shrinks', () => {
    expect(layoutLabels(inputFor(400, 4, 12)).compass).toHaveLength(16);
    expect(layoutLabels(inputFor(80, 4, 12)).compass).toHaveLength(16);
    expect(layoutLabels(inputFor(60, 4, 12)).compass).toHaveLength(8);
    expect(layoutLabels(inputFor(20, 4, 12)).compass).toHaveLength(8);
    expect(layoutLabels(inputFor(10, 4, 12)).compass).toHaveLength(4);
  });

  it('marks the cardinal directions as major and uses the requested language', () => {
    const layout = layoutLabels({ ...inputFor(400, 4, 12), language: 'de' });
    expect(layout.compass.filter((c) => c.major).map((c) => c.text)).toEqual(['N', 'O', 'S', 'W']);
  });

  it('places ring labels inside the outer ring', () => {
    const input = inputFor(400, 4, 12);
    const layout = layoutLabels(input);
    layout.rings.forEach((label) => expect(Math.hypot(label.x, label.y)).toBeLessThan(input.radius));
  });

  it('uses the computed angle between compass labels unless one is given', () => {
    expect(layoutLabels(inputFor(400, 4, 12)).ringAngle).toBe(78.75);
    expect(layoutLabels({ ...inputFor(400, 4, 12), ringLabelAngle: 30 }).ringAngle).toBe(30);
  });

  it('moves the labels to another angle when the preferred one collides with a compass label', () => {
    const input = inputFor(60, 5, 12);
    const preferred = layoutLabels({ ...input, ringLabelAngle: 78.75 });
    const automatic = layoutLabels(input);
    expect(automatic.rings.length).toBeGreaterThanOrEqual(preferred.rings.length);
    expect(automatic.rings.length).toBeGreaterThan(0);
  });

  it('keeps a clear gap between ring labels and compass labels at several sizes', () => {
    for (const radius of [60, 75, 90, 120]) {
      const input = inputFor(radius, 4, 12);
      const layout = layoutLabels(input);
      layout.rings.forEach((ring) =>
        layout.compass.forEach((compass) => expect(boxesOverlap(ring.box, compass.box, minimumGap(12))).toBe(false))
      );
    }
  });

  it('works with real radial scales', () => {
    const scale = radialScale(37);
    const rings = scale.rings.map((value) => ({ value, radius: (value / scale.max) * 140 }));
    expect(layoutLabels({ ...inputFor(140, 4, 12), rings }).rings.length).toBeGreaterThan(0);
  });
});

describe('chooseRingAngle', () => {
  const uniform = Array.from({ length: 16 }, () => 6.25);

  it('uses the angle closest to the preferred one for uniform data', () => {
    expect(chooseRingAngle(16, uniform)).toBe(78.75);
    expect(chooseRingAngle(8, uniform.slice(0, 8))).toBe(67.5);
    expect(chooseRingAngle(4, uniform.slice(0, 4))).toBe(45);
  });

  it('avoids sectors with data', () => {
    const east = uniform.map((_, i) => (i === 4 || i === 3 ? 40 : 1));
    const angle = chooseRingAngle(16, east);
    expect(angle).not.toBe(78.75);
    expect(angle).toBeLessThan(56.25);
  });

  it('prefers the empty gap closest to the preferred angle', () => {
    const weights = uniform.map((_, i) => (i === 3 || i === 4 || i === 5 ? 20 : 0));
    expect(chooseRingAngle(16, weights)).toBe(33.75);
  });

  it('works when sectors and compass labels differ in number', () => {
    expect([22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5]).toContain(
      chooseRingAngle(8, [0, 0, 0, 0, 50, 0, 0, 0, 0, 0, 0, 50])
    );
  });

  it('is used by layoutLabels unless an explicit angle is given', () => {
    const east = uniform.map((_, i) => (i === 4 ? 90 : 1));
    const input = { ...inputFor(400, 4, 12), sectorWeights: east };
    expect(layoutLabels(input).ringAngle).not.toBe(78.75);
    expect(layoutLabels({ ...input, ringLabelAngle: 10 }).ringAngle).toBe(10);
    expect(layoutLabels({ ...input, sectorWeights: uniform }).ringAngle).toBe(78.75);
  });
});

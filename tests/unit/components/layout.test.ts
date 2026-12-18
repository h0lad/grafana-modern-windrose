import { MIN_PLOT_RADIUS, chooseLayout, computeLayout } from '../../../src/components/layout';

describe('computeLayout', () => {
  it('puts the legend on the right for wide panels', () => {
    const l = computeLayout(800, 400, 'right');
    expect(l.legend).toBe('right');
    expect(l.plotW + l.legendW).toBe(800);
    expect(l.plotH).toBe(400);
  });

  it('switches to bottom when width is below 1.3 x height', () => {
    const l = computeLayout(500, 400, 'right');
    expect(l.legend).toBe('bottom');
    expect(l.plotH + l.legendH).toBe(400);
  });

  it('keeps an explicit bottom legend', () => {
    expect(computeLayout(900, 300, 'bottom').legend).toBe('bottom');
  });

  it('hides the legend when requested or when the plot would be too small', () => {
    expect(computeLayout(800, 400, 'hidden').legend).toBe('hidden');
    const tiny = computeLayout(260, 150, 'right');
    expect(tiny.legend).toBe('hidden');
    expect(tiny.plotW).toBe(260);
    expect(computeLayout(150, 180, 'bottom').legend).toBe('hidden');
  });

  it('reports empty layouts for degenerate sizes', () => {
    for (const [w, h] of [
      [0, 0],
      [1, 1],
      [-5, 100],
      [NaN, 100],
      [100, Infinity],
    ]) {
      expect(computeLayout(w, h, 'right').empty).toBe(true);
    }
  });

  it('guarantees the minimum plot radius when a legend is shown', () => {
    const l = computeLayout(700, 350, 'right');
    expect(Math.min(l.plotW, l.plotH) / 2).toBeGreaterThan(MIN_PLOT_RADIUS);
  });
});

it('omits a legend that cannot fit either beside or below a shallow panel', () => {
  const result = chooseLayout(800, 150, 'right', () => ({ fits: false }) as never);
  expect(result.layout.legend).toBe('hidden');
});

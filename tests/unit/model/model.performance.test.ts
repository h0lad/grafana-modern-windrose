import { frame, dir, speed, time } from '../../fixtures/frames';
import type { BinParams } from '../../../src/model/bin';
import { bin } from '../../../src/model/bin';
import { buildClasses } from '../../../src/model/classes';
import type { Series } from '../../../src/model/extract';
import { analyze } from '../../../src/model/pipeline';

const classes = buildClasses(
  { classMode: 'beaufort', customBreaks: '', classStep: 2, classCount: 6, calmThreshold: 0.5, calmDisplay: 'center' },
  'm/s'
);
const params: BinParams = {
  sectors: 16,
  convention: 'from',
  calmThreshold: 0.5,
  calmDisplay: 'center',
  classes: classes.classes,
};

describe('performance', () => {
  it('bins 1e6 samples in less than 1500 ms', () => {
    const sampleCount = 1_000_000;
    const speed = new Float64Array(sampleCount);
    const direction = new Float64Array(sampleCount);
    let state = 12345;
    for (let i = 0; i < sampleCount; i++) {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      speed[i] = (state % 3000) / 100;
      direction[i] = (state >> 4) % 720;
    }
    const big: Series = { name: 'big', speedMs: speed, dir: direction, unit: 'm/s' };
    const start = performance.now();
    const r = bin([big], undefined, params);
    const elapsedMs = performance.now() - start;
    expect(r.counts.rows).toBe(sampleCount);
    expect(elapsedMs).toBeLessThan(1500);
  });

  it('processes 1e6 rows through the whole pipeline in reasonable time', () => {
    const rows = 1_000_000;
    const times = Array.from({ length: rows }, (_, i) => i * 1000);
    const speeds = Array.from({ length: rows }, (_, i) => (i % 300) / 10);
    const directions = Array.from({ length: rows }, (_, i) => (i * 7) % 360);
    const start = performance.now();
    const analysis = analyze([frame([time(times), speed(speeds, 'velocityms'), dir(directions)])], {
      weighting: 'time',
    });
    const elapsedMs = performance.now() - start;
    expect(analysis.status).toBe('ok');
    expect(analysis.bin!.counts.rows).toBe(rows);
    expect(elapsedMs).toBeLessThan(5000);
  });
});

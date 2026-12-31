import { dir, frame, speed, time } from '../../fixtures/frames';
import { ariaSummary, describeSector, legendContent, summaryLines } from '../../../src/model/describe';
import { analyze } from '../../../src/model/pipeline';

const minuteFrame = (s: unknown[], d: unknown[], unit?: string) =>
  frame([time(s.map((_, i) => i * 60_000)), speed(s, unit), dir(d)]);

describe('analyze', () => {
  it('runs the full pipeline and percentages add up to 100', () => {
    const a = analyze([minuteFrame([1, 2, 4, 6, 0.1], [0, 0, 90, 90, 0])], {});
    expect(a.status).toBe('ok');
    expect(a.summary?.calm).toBe(1);
    expect(a.bin?.denominator).toBe(5);
    expect(a.calmPct).toBeCloseTo(20, 8);
    expect(a.sectorPct[0]).toBeCloseTo(40, 8);
    expect(a.sectorPct[4]).toBeCloseTo(40, 8);
    expect(a.notes.join()).toMatch(/assumes m\/s/);
    const total = a.sectorPct.reduce((x, y) => x + y, 0) + a.calmPct;
    expect(total).toBeCloseTo(100, 8);
  });

  it('removes calms from the denominator in exclude mode and says so', () => {
    const a = analyze([minuteFrame([0.1, 4], [0, 0], 'velocityms')], { calmDisplay: 'exclude' });
    expect(a.sectorPct[0]).toBeCloseTo(100, 8);
    expect(a.calmPct).toBe(0);
    expect(a.notes.join()).toMatch(/excluded from the percentages/);
    expect(legendContent(a).calm).toBeUndefined();
  });

  it('weights by time and falls back to samples without a time field', () => {
    const timed = frame([time([0, 10_000, 70_000]), speed([5, 5, 5], 'velocityms'), dir([0, 90, 90])]);
    const weighted = analyze([timed], { weighting: 'time' });
    expect(weighted.weighting).toBe('time');
    expect(weighted.notes.join()).toMatch(/weighted by the time/);
    expect(weighted.sectorPct[0]).toBeLessThan(weighted.sectorPct[4]);
    const untimed = analyze([frame([speed([5, 5], 'velocityms'), dir([0, 90])])], { weighting: 'time' });
    expect(untimed.weighting).toBe('samples');
    expect(untimed.notes.join()).toMatch(/needs a time field/);
  });

  it('converts to the display unit', () => {
    const a = analyze([minuteFrame([10], [0], 'velocityms')], { displayUnit: 'km/h' });
    expect(a.displayUnit).toBe('km/h');
    expect(summaryLines(a, 'en').join()).toMatch(/36 km\/h/);
    expect(analyze([minuteFrame([10], [0], 'velocityms')], { displayUnit: 'bft' }).summary?.maxMs).toBe(10);
  });

  it('warns when sectors exceed a fixed radial maximum', () => {
    const a = analyze([minuteFrame([5, 5], [0, 0], 'velocityms')], { radialMax: 10 });
    expect(a.warnings.join()).toMatch(/clips them/);
  });

  it('describes sectors for tooltips and aria labels', () => {
    const a = analyze([minuteFrame([2, 4, 4], [0, 0, 20], 'velocityms')], { compassLabels: 'de' });
    const north = describeSector(a, 0, 'de');
    expect(north.name).toBe('N');
    expect(north.totalPct).toBeCloseTo(66.666, 2);
    expect(north.ariaLabel).toMatch(/^N: 66\.7 %; /);
    const nne = describeSector(a, 1, 'de');
    expect(nne.name).toBe('NNO');
    expect(ariaSummary(a, 'de')).toMatch(/^Wind rose, 16 sectors/);
    expect(ariaSummary(analyze([minuteFrame([2], [0])], { directionConvention: 'to' }), 'en')).toMatch(/towards/);
    expect(summaryLines({ ...a, summary: undefined }, 'en')).toEqual([]);
  });

  it('reports status for empty and field-less data', () => {
    expect(analyze([], {}).status).toBe('no-data');
    expect(analyze(undefined, {}).status).toBe('no-data');
    expect(analyze([frame([{ name: 'foo', values: [1] }])], {}).status).toBe('no-fields');
  });

  it('turns exceptions into an error status instead of throwing', () => {
    const hostile = {
      fields: [
        {
          name: 'a',
          type: 'number',
          config: {},
          get values(): number[] {
            throw new Error('x');
          },
        },
      ],
      length: 1,
    };
    expect(() => analyze([hostile as never], {})).not.toThrow();
  });
});

describe('summary formatting', () => {
  it('shows each summary metric once without sample-count text', () => {
    const a = analyze([minuteFrame([1, 2, 3], [0, 0, 0], 'velocityms')], {});
    expect(summaryLines(a, 'en')[0]).toBe('Mean: 2 m/s');
    expect(summaryLines(a, 'en').join()).not.toMatch(/valid|samples|Calm|max/);
    expect(summaryLines(a, 'en').join('\n')).toMatch(/Prevailing: N \(100 %\)/);
  });
});

describe('formatter output spacing', () => {
  const NO_BREAK_SPACES = /[\u00a0\u202f]/;

  it('contains no no-break or narrow no-break space in summaries', () => {
    const a = analyze([minuteFrame([1, 2, 4, 6, 0.1], [0, 0, 90, 90, 0], 'velocityms')], {});
    const texts = [...summaryLines(a, 'en'), ariaSummary(a, 'en'), JSON.stringify(describeSector(a, 0, 'en'))];
    expect(texts.join('\n')).not.toMatch(NO_BREAK_SPACES);
  });
});

describe('calm label in the display unit', () => {
  it.each([
    ['km/h', 'Calm (< 1.8 km/h)'],
    ['kn', 'Calm (< 1.0 kn)'],
    ['mph', 'Calm (< 1.1 mph)'],
    ['bft', 'Calm (Bft 0)'],
    ['m/s', 'Calm (< 0.5 m/s)'],
  ] as const)('uses %s in the calm legend row without duplicating it in the summary', (displayUnit, label) => {
    const a = analyze([minuteFrame([0.1, 4], [0, 0], 'velocityms')], { displayUnit });
    expect(summaryLines(a, 'en').join()).not.toContain('Calm');
    expect(legendContent(a).calm?.full).toBe(label);
  });
});

describe('legendContent', () => {
  it('provides full and compact legend texts', () => {
    const a = analyze([minuteFrame([0.1, 2, 4, 6, 9, 5], [0, 0, 90, 90, 90, NaN], 'velocityms')], {
      showStatistics: true,
    });
    const content = legendContent(a);
    expect(content.rows).toHaveLength(7);
    expect(content.rows[0]).toMatchObject({ full: '0.5–3.4 m/s · Bft 1–2', compact: 'Bft 1–2', share: '20 %' });
    expect(content.calm).toEqual({ full: 'Calm (< 0.5 m/s)', compact: 'Calm', share: '20 %' });
    expect(content.compactSummary).toBe('mean 4.4 m/s · E 60 % · 1 excluded');
    expect(content.unit).toBe('m/s');
  });

  it('handles analyses without bins and Beaufort display', () => {
    const empty = legendContent(analyze([], { showStatistics: true }));
    expect(empty).toMatchObject({ rows: [], compactSummary: '', summary: [] });
    const bft = legendContent(
      analyze([minuteFrame([4], [0], 'velocityms')], { displayUnit: 'bft', calmDisplay: 'exclude' })
    );
    expect(bft.unit).toBe('m/s');
    expect(bft.calm).toBeUndefined();
  });

  it('omits speeds when none are valid', () => {
    const content = legendContent(analyze([minuteFrame([null], [0])], { showStatistics: true }));
    expect(content.compactSummary).toBe('1 excluded');
  });
});

it('uses the speed field unit for unlabelled gusts and preserves the original frequency matrix', () => {
  const base = [time([0, 1000, 2000]), speed([18, 0, 36], 'velocitykmh'), dir([180, 0, 225])];
  const control = analyze([frame(base)], {});
  const result = analyze([frame([speed([36, null, 72], undefined, 'gust'), ...base])], { gustField: 'gust' });
  expect(result.profile?.gusts).toMatchObject({ count: 2, min: 10, median: 15, max: 20 });
  expect(result.matrixPct).toEqual(control.matrixPct);
  expect(result.calmPct).toEqual(control.calmPct);
});

it('counts coincident gusts by their own bearing, excluding absent and out-of-range observations', () => {
  const settings = {
    gustRose: true,
    gustField: 'peak',
    gustDirectionField: 'bearing',
    weighting: 'time',
    displayUnit: 'bft',
  };
  const data = frame([
    time([0, 0, 0, 1, 100, 101, 102, 103, 104]),
    speed([11, 13, 16, 10, 9, 10, 0, 12, 10], undefined, 'peak'),
    dir([360, 90, 225, 0, null, 361, 90, -1, 90], 'bearing'),
    dir(Array(9).fill(180)),
  ]);
  const result = analyze([data], settings, undefined, { from: 0, to: 103 });
  expect(result.weighting).toBe('samples');
  expect(result.summary).toMatchObject({ sectored: 4, missingDirection: 3, calm: 1 });
  expect([0, 4, 10].map((i) => result.sectorPct[i])).toEqual([50, 25, 25]);
  expect(result.displayUnit).toBe('m/s');
  expect(ariaSummary(result, 'en')).toContain('4 included');
  expect(analyze([data], { ...settings, gustDirectionField: 'unknown' }).status).toBe('no-fields');
  expect(analyze([data], { ...settings, gustDirectionField: 'peak' }).status).toBe('no-fields');
  expect(analyze([data], { ...settings, directionField: 'bearing' }).status).toBe('no-fields');
  expect(analyze([data], { ...settings, speedField: 'peak' }).status).toBe('no-fields');
  expect(analyze([data], { ...settings, gustField: 'time' }).status).toBe('no-fields');
  expect(analyze([data], { ...settings, gustDirectionField: 'time' }).status).toBe('no-fields');
  expect(analyze([data], { ...settings, gustField: '' }).status).toBe('no-fields');
});

it('refuses ambiguous gust columns and never uses an unrelated direction when a row is short', () => {
  const options = { gustRose: true, gustField: 'peak', gustDirectionField: 'bearing' };
  const gust = speed([150, 150.01, NaN, -999, 0, 9, 10], undefined, 'peak');
  const bearing = dir([360, 0, 90, 90, 90, 359.99], 'bearing');
  expect(analyze([frame([gust, bearing, bearing])], options).status).toBe('no-fields');
  const model = analyze([frame([gust, bearing, dir(Array(7).fill(90))])], options);
  expect(model.summary).toMatchObject({ sectored: 2, calm: 1, invalidSpeed: 3, missingDirection: 1 });
  expect(model.sectorPct[0]).toBe(100);
});
it('counts thousands of simultaneous bearings with constant report weights', () => {
  const n = 5000;
  const model = analyze(
    [
      frame([
        time(Array(n).fill(1000)),
        speed(Array(n).fill(12), undefined, 'peak'),
        dir(
          Array.from({ length: n }, (_, i) => (i % 4) * 90),
          'bearing'
        ),
      ]),
    ],
    { gustRose: true, gustField: 'peak', gustDirectionField: 'bearing', weighting: 'time', sectors: 4 }
  );
  expect(Array.from(model.sectorPct)).toEqual([25, 25, 25, 25]);
  expect(model.summary?.sectored).toBe(n);
});

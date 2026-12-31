import { dir, frame, speed, time } from '../../fixtures/frames';
import { extractSeries } from '../../../src/model/extract';

const opts = { speedField: '', directionField: '', inputUnit: 'auto' as const, seriesMode: 'combine' as const };

describe('auto-detection', () => {
  it('uses the chosen observation clock over query and valid times', () => {
    const data = frame([
      time([9, 9]),
      { name: 'valid_time', values: [5, 6] },
      { name: 'observed', values: ['1970-01-01T00:00:01Z', '2000'] },
      speed([2, 4]),
      dir([90, 180]),
    ]);
    const result = extractSeries([data], { ...opts, timeField: 'observed' });
    expect(Array.from(result.series[0].time!)).toEqual([1000, 2000]);
    const fallback = extractSeries([data], { ...opts, timeField: 'removed' });
    expect(fallback.warnings.join(' ')).toContain('removed');
    expect(Array.from(fallback.series[0].time!)).toEqual([5, 6]);
  });

  it('recognizes an ISO timestamp column in table data', () => {
    const data = frame([{ name: 'timestamp', values: ['1970-01-01T00:00:01Z'] }, speed([2]), dir([90])]);
    expect(extractSeries([data], opts).series[0].time?.[0]).toBe(1000);
  });

  it('detects speed and direction by name', () => {
    const r = extractSeries([frame([time([0, 1]), speed([1, 2]), dir([10, 20])])], opts);
    expect(r.status).toBe('ok');
    expect(r.speedFieldName).toBe('speed');
    expect(r.directionFieldName).toBe('dir');
    expect(Array.from(r.series[0].dir)).toEqual([10, 20]);
    expect(Array.from(r.series[0].speedMs)).toEqual([1, 2]);
    expect(r.series[0].time).toBeDefined();
  });

  it.each([
    ['Windrichtung', 'Windgeschwindigkeit'],
    ['wd', 'ws'],
    ['winddir', 'wind'],
    ['wind_direction', 'gust'],
    ['Richtung', 'Böe'],
  ])('detects direction %p and speed %p', (d, s) => {
    const r = extractSeries(
      [
        frame([
          { name: s, values: [3] },
          { name: d, values: [90] },
        ]),
      ],
      opts
    );
    expect(r.status).toBe('ok');
    expect(r.directionFieldName).toBe(d);
    expect(r.speedFieldName).toBe(s);
  });

  it('does not take the direction field as speed although the name contains wind', () => {
    const r = extractSeries(
      [
        frame([
          { name: 'wind_dir', values: [90] },
          { name: 'wind_speed', values: [3] },
        ]),
      ],
      opts
    );
    expect(r.directionFieldName).toBe('wind_dir');
    expect(r.speedFieldName).toBe('wind_speed');
  });

  it('prefers units over names', () => {
    const r = extractSeries(
      [
        frame([
          { name: 'a', values: [1], unit: 'velocitykmh' },
          { name: 'b', values: [5], unit: 'degree' },
          { name: 'wind', values: [7] },
        ]),
      ],
      opts
    );
    expect(r.speedFieldName).toBe('a');
    expect(r.directionFieldName).toBe('b');
    expect(r.inputUnit).toBe('km/h');
  });

  it('prefers explicit picks, also by display name', () => {
    const f = frame([
      { name: 'x', values: [1, 2], displayName: 'My speed' },
      { name: 'y', values: [10, 20] },
      { name: 'speed', values: [99, 99] },
      { name: 'dir', values: [0, 0] },
    ]);
    const r = extractSeries([f], { ...opts, speedField: 'My speed', directionField: 'y' });
    expect(Array.from(r.series[0].speedMs)).toEqual([1, 2]);
    expect(Array.from(r.series[0].dir)).toEqual([10, 20]);
    expect(r.warnings).toEqual([]);
  });

  it('warns and auto-detects when an explicit pick does not exist', () => {
    const r = extractSeries([frame([speed([1]), dir([2])])], { ...opts, speedField: 'nope' });
    expect(r.status).toBe('ok');
    expect(r.warnings.join()).toMatch(/Could not find the speed field "nope"/);
  });

  it('reports no-fields with the available candidates', () => {
    const r = extractSeries(
      [
        frame([
          { name: 'foo', values: [1] },
          { name: 'bar', values: [2] },
        ]),
      ],
      opts
    );
    expect(r.status).toBe('no-fields');
    expect(r.message).toMatch(/speed and direction/);
    expect(r.message).toMatch(/foo, bar/);
  });

  it('reports the missing role and the detected one', () => {
    const r = extractSeries([frame([speed([1])])], opts);
    expect(r.status).toBe('no-fields');
    expect(r.message).toMatch(/Could not find a direction field/);
    expect(r.message).toMatch(/speed "speed"/);
  });
});

describe('value parsing and units', () => {
  it('parses numeric strings and turns everything else into NaN', () => {
    const r = extractSeries([frame([speed(['1.5', 'x', null, '', 3]), dir(['90', 'N', '', null, 'abc'])])], opts);
    const s = r.series[0];
    expect(s.speedMs[0]).toBe(1.5);
    expect(Number.isNaN(s.speedMs[1])).toBe(true);
    expect(Number.isNaN(s.speedMs[2])).toBe(true);
    expect(Number.isNaN(s.speedMs[3])).toBe(true);
    expect(s.speedMs[4]).toBe(3);
    expect(s.dir[0]).toBe(90);
    expect(Array.from(s.dir.slice(1)).every(Number.isNaN)).toBe(true);
  });

  it('converts with the field unit and notes the m/s fallback', () => {
    const km = extractSeries([frame([speed([36], 'velocitykmh'), dir([0])])], opts);
    expect(km.series[0].speedMs[0]).toBeCloseTo(10, 10);
    expect(km.notes).toEqual([]);
    const none = extractSeries([frame([speed([36]), dir([0])])], opts);
    expect(none.series[0].speedMs[0]).toBe(36);
    expect(none.notes[0]).toMatch(/assumes m\/s/);
  });

  it('lets an explicit input unit override the field unit', () => {
    const r = extractSeries([frame([speed([10], 'velocityms'), dir([0])])], { ...opts, inputUnit: 'kn' });
    expect(r.series[0].speedMs[0]).toBeCloseTo(5.14444, 4);
  });

  it('accepts Date and ISO string time values', () => {
    const f = frame([
      { name: 'time', type: 'time', values: [new Date(1000), '1970-01-01T00:00:02Z', 'garbage', null] },
      speed([1, 1, 1, 1]),
      dir([1, 1, 1, 1]),
    ]);
    const t = extractSeries([f], opts).series[0].time!;
    expect(Array.from(t.slice(0, 2))).toEqual([1000, 2000]);
    expect(Number.isNaN(t[2])).toBe(true);
    expect(Number.isNaN(t[3])).toBe(true);
  });
});

describe('multi-frame input', () => {
  it('joins separate speed and direction frames on time', () => {
    const a = frame([time([0, 10, 20]), speed([1, 2, 3])]);
    const b = frame([time([0, 10, 20]), dir([100, 200, 300])]);
    const r = extractSeries([a, b], opts);
    expect(r.series).toHaveLength(1);
    expect(Array.from(r.series[0].dir)).toEqual([100, 200, 300]);
    expect(r.notes.join()).toMatch(/joined on time/);
  });

  it('joins on a shared key field', () => {
    const a = frame([{ name: 'h', values: ['a', 'b'] }, speed([1, 2])]);
    const b = frame([{ name: 'h', values: ['b', 'a'] }, dir([20, 10])]);
    const r = extractSeries([a, b], opts);
    expect(Array.from(r.series[0].speedMs)).toEqual([1, 2]);
    expect(Array.from(r.series[0].dir)).toEqual([10, 20]);
    expect(r.notes.join()).toMatch(/joined on "h"/);
  });

  it('joins by row position with a note when neither time nor key exist', () => {
    const r = extractSeries([frame([speed([1, 2])]), frame([dir([5, 6])])], opts);
    expect(Array.from(r.series[0].dir)).toEqual([5, 6]);
    expect(r.notes.join()).toMatch(/row position/);
  });

  it('combines several paired frames', () => {
    const r = extractSeries([frame([speed([1]), dir([1])]), frame([speed([2]), dir([2])])], opts);
    expect(r.series).toHaveLength(2);
  });

  it('pairs several speed frames with a single direction frame', () => {
    const r = extractSeries(
      [frame([time([0]), speed([1])]), frame([time([0]), speed([2])]), frame([time([0]), dir([7])])],
      opts
    );
    expect(r.series).toHaveLength(2);
    expect(r.series[1].dir[0]).toBe(7);
  });

  it('warns about samples that could not be joined', () => {
    const a = frame([time([0, 1_000_000]), speed([1, 2])]);
    const b = frame([time([0, 10]), dir([1, 2])]);
    const r = extractSeries([a, b], opts);
    expect(r.unjoined).toBe(1);
    expect(r.warnings.join()).toMatch(/no matching direction/);
  });

  it('ignores frames with neither field', () => {
    const r = extractSeries([frame([{ name: 'foo', values: [1] }]), frame([speed([1]), dir([2])])], opts);
    expect(r.series).toHaveLength(1);
  });
});

describe('status', () => {
  it('reports no data for empty input', () => {
    expect(extractSeries(undefined, opts).status).toBe('no-data');
    expect(extractSeries([], opts).status).toBe('no-data');
    expect(extractSeries([frame([speed([]), dir([])])], opts).status).toBe('no-data');
    expect(extractSeries([frame([])], opts).status).toBe('no-data');
  });

  it('truncates mismatched field lengths inside one frame with a warning', () => {
    const r = extractSeries([frame([speed([1, 2, 3]), dir([1, 2])])], opts);
    expect(r.series[0].speedMs).toHaveLength(2);
    expect(r.warnings.join()).toMatch(/different lengths/);
  });
});

describe('regression: unit applied to every field of a frame', () => {
  const withUnit = (fields: Array<{ name: string; values: unknown[]; type?: string }>) =>
    frame(fields.map((f) => ({ ...f, unit: 'velocityms' })));

  it('joins the provisioned two-query CSV shape on the string key and ignores the key as speed', () => {
    const speedFrame = withUnit([
      { name: 'h', type: 'string', values: ['a', 'b', 'c'] },
      { name: 'speed', type: 'number', values: [3, 5, 7] },
    ]);
    const directionFrame = withUnit([
      { name: 'h', type: 'string', values: ['c', 'a', 'b'] },
      { name: 'dir', type: 'number', values: [90, 0, 180] },
    ]);
    const result = extractSeries([speedFrame, directionFrame], opts);
    expect(result.status).toBe('ok');
    expect(result.speedFieldName).toBe('speed');
    expect(result.directionFieldName).toBe('dir');
    expect(Array.from(result.series[0].speedMs)).toEqual([3, 5, 7]);
    expect(Array.from(result.series[0].dir)).toEqual([0, 180, 90]);
    expect(result.notes.join()).toMatch(/joined on "h"/);
  });

  it('works with numeric keys and swapped field order', () => {
    const speedFrame = withUnit([
      { name: 'speed', type: 'number', values: [3, 5] },
      { name: 'h', type: 'number', values: [1, 2] },
    ]);
    const directionFrame = withUnit([
      { name: 'dir', type: 'number', values: [180, 0] },
      { name: 'h', type: 'number', values: [2, 1] },
    ]);
    const result = extractSeries([speedFrame, directionFrame], opts);
    expect(Array.from(result.series[0].dir)).toEqual([0, 180]);
  });

  it('accepts a string-typed speed column holding numeric text', () => {
    const result = extractSeries(
      [
        withUnit([
          { name: 'value', type: 'string', values: ['5', 'x'] },
          { name: 'dir', type: 'number', values: [0, 0] },
        ]),
      ],
      opts
    );
    expect(result.speedFieldName).toBe('value');
    expect(result.series[0].speedMs[0]).toBe(5);
  });

  it('prefers a unit field that also matches the speed name', () => {
    const result = extractSeries(
      [
        withUnit([
          { name: 'a', values: [1] },
          { name: 'wind', values: [2] },
          { name: 'dir', values: [0] },
        ]),
      ],
      opts
    );
    expect(result.speedFieldName).toBe('wind');
  });

  it('accepts a degree-unit string column holding numeric text as direction', () => {
    const result = extractSeries(
      [
        frame([
          { name: 'x', values: ['90'], unit: 'degree' },
          { name: 'wind', values: [3] },
        ]),
      ],
      opts
    );
    expect(result.directionFieldName).toBe('x');
  });
});

describe('Prometheus instant table shape', () => {
  const promA = (name = 'Value #A') =>
    frame([
      time([1000, 1000, 1000]),
      { name: 'h', type: 'string', values: ['1', '2', '3'] },
      { name, type: 'number', values: [3, 5, 7] },
    ]);
  const promB = (name = 'Value #B') =>
    frame([
      time([1000, 1000, 1000]),
      { name: 'h', type: 'string', values: ['3', '1', '2'] },
      { name, type: 'number', values: [90, 0, 180] },
    ]);

  it('joins on h with explicit field picks', () => {
    const result = extractSeries([promA(), promB()], { ...opts, speedField: 'Value #A', directionField: 'Value #B' });
    expect(result.status).toBe('ok');
    expect(Array.from(result.series[0].speedMs)).toEqual([3, 5, 7]);
    expect(Array.from(result.series[0].dir)).toEqual([0, 180, 90]);
    expect(result.notes.join()).toMatch(/joined on "h"/);
  });

  it('joins on h using per-field units', () => {
    const a = frame([
      time([1000, 1000]),
      { name: 'h', type: 'string', values: ['1', '2'] },
      { name: 'Value #A', type: 'number', values: [3, 5], unit: 'velocitykmh' },
    ]);
    const b = frame([
      time([1000, 1000]),
      { name: 'h', type: 'string', values: ['2', '1'] },
      { name: 'Value #B', type: 'number', values: [180, 0], unit: 'degree' },
    ]);
    const result = extractSeries([a, b], opts);
    expect(result.status).toBe('ok');
    expect(result.inputUnit).toBe('km/h');
    expect(Array.from(result.series[0].dir)).toEqual([0, 180]);
  });

  it('reports no-fields when nothing identifies speed and direction', () => {
    expect(extractSeries([promA(), promB()], opts).status).toBe('no-fields');
  });
});

describe('Vector-like field values', () => {
  it('reads values exposed through get() and length', () => {
    const vectorOf = (values: number[]) => ({ length: values.length, get: (i: number) => values[i] });
    const f = frame([speed([0, 0]), dir([0, 0])]);
    (f.fields[0] as { values: unknown }).values = vectorOf([4, 6]);
    (f.fields[1] as { values: unknown }).values = vectorOf([90, 180]);
    const result = extractSeries([f], opts);
    expect(Array.from(result.series[0].speedMs)).toEqual([4, 6]);
    expect(Array.from(result.series[0].dir)).toEqual([90, 180]);
  });
});

describe('extraction diagnostics', () => {
  it.each([
    [1, '1 speed sample had no matching direction sample and was dropped.'],
    [2, '2 speed samples had no matching direction sample and were dropped.'],
  ])('reports %p unmatched speed samples', (missing, warning) => {
    const result = extractSeries(
      [
        frame([
          speed(Array(missing + 1).fill(5)),
          { name: 'station', values: Array.from({ length: missing + 1 }, (_, i) => String(i)) },
        ]),
        frame([dir([90]), { name: 'station', values: ['0'] }]),
      ],
      opts
    );
    expect(result.warnings).toEqual([warning]);
    expect(result.notes).toContain('Speed and direction frames were joined on "station".');
  });

  it('reports both available and detected fields when a role is missing', () => {
    const result = extractSeries([frame([dir([90]), { name: 'station', values: ['A'] }])], opts);
    expect(result.message).toBe(
      'Could not find a speed field. Detected: direction "dir". Available fields: dir, station. Select the fields in the panel options under Wind Rose > Fields.'
    );
  });

  it('reports a time tolerance and preserves joined times', () => {
    const result = extractSeries(
      [frame([time([0, 10_000]), speed([2, 4], 'velocityms')]), frame([time([0, 10_000]), dir([90, 180])])],
      opts
    );
    expect(result.notes).toEqual([
      'Speed and direction frames were joined on time: exact matches first, then the nearest sample within ±5 s.',
    ]);
    expect(Array.from(result.series[0].time!)).toEqual([0, 10_000]);
  });

  it('reports exact time joins without a sampling interval', () => {
    const result = extractSeries([frame([time([0]), speed([2], 'velocityms')]), frame([time([0]), dir([90])])], opts);
    expect(result.notes).toEqual(['Speed and direction frames were joined on time.']);
  });

  it('pairs multiple speed and direction frames by their order', () => {
    const result = extractSeries(
      [
        frame([speed([2], 'velocityms')]),
        frame([speed([3.6], 'velocitykmh')]),
        frame([dir([90])]),
        frame([dir([180])]),
      ],
      opts
    );
    expect(result.series.map((series) => Array.from(series.dir))).toEqual([[90], [180]]);
    expect(result.inputUnit).toBe('m/s');
    expect(result.speedField?.config.unit).toBe('velocityms');
    expect(result.series.map((series) => Array.from(series.speedMs))).toEqual([[2], [1]]);
  });

  it('excludes non-data fields from available candidates and join keys', () => {
    const result = extractSeries(
      [
        frame([speed([2], 'velocityms'), { name: 'enabled', type: 'boolean', values: [true] }]),
        frame([dir([90]), { name: 'enabled', type: 'boolean', values: [false] }]),
      ],
      opts
    );
    expect(result.candidates.all).toEqual(['speed', 'dir']);
    expect(result.series[0].dir[0]).toBe(90);
    expect(result.notes).toEqual([
      'Speed and direction frames were joined by row position because they share no time or key field.',
    ]);
  });

  it('does not use a direction field with a speed unit as the speed', () => {
    const result = extractSeries(
      [
        frame([
          { name: 'wind_direction', values: [90], unit: 'velocityms' },
          { name: 'value', values: [3], unit: 'velocityms' },
        ]),
      ],
      opts
    );
    expect(result.speedFieldName).toBe('value');
    expect(result.directionFieldName).toBe('wind_direction');
  });

  it('does not auto-select nonnumeric unit fields', () => {
    const result = extractSeries(
      [
        frame([
          { name: 'value', values: ['invalid'], unit: 'velocityms' },
          { name: 'bearing', values: ['invalid'], unit: 'degree' },
        ]),
      ],
      opts
    );
    expect(result.status).toBe('no-fields');
    expect(result.candidates.speed).toEqual([]);
    expect(result.candidates.direction).toEqual([]);
  });
});

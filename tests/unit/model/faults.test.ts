import { frame, dir, speed, time } from '../../fixtures/frames';
import { hexToRgb, oklabToHex, rgbToOklab } from '../../../src/model/colors';
import { NO_DIRECTION_SAMPLES_MESSAGE, NO_VALID_SAMPLES_MESSAGE, emptyMessage } from '../../../src/model/describe';
import { extractSeries } from '../../../src/model/extract';
import { joinSides } from '../../../src/model/join';
import { layoutLabels } from '../../../src/model/labels';
import { normalizeOptions } from '../../../src/model/options';
import { analyze } from '../../../src/model/pipeline';

const opts = { speedField: '', directionField: '', inputUnit: 'auto' as const, seriesMode: 'combine' as const };

describe('colour conversion', () => {
  it.each(['#000000', '#010203', '#ffffff', '#0a0a0a'])('round-trips %p through both sRGB branches', (hex) => {
    expect(oklabToHex(rgbToOklab(hexToRgb(hex)))).toBe(hex);
  });
});

describe('messages for empty analyses', () => {
  it('names the reason', () => {
    expect(emptyMessage(analyze([frame([speed([null]), dir([0])])], {}))).toBe(NO_VALID_SAMPLES_MESSAGE);
    expect(emptyMessage(analyze([frame([speed([5]), dir(['N'])])], {}))).toBe(NO_DIRECTION_SAMPLES_MESSAGE);
    expect(emptyMessage(analyze([frame([speed([5]), dir([0])])], {}))).toBeUndefined();
  });
});

describe('extract edge cases', () => {
  it('handles frames without a numeric length', () => {
    const f = frame([speed([5]), dir([0])]);
    delete (f as { length?: number }).length;
    expect(extractSeries([f], opts).status).toBe('ok');
  });

  it('maps non-finite and unparseable times to NaN', () => {
    const f = frame([time([Infinity, NaN, 5]), speed([1, 1, 1]), dir([1, 1, 1])]);
    const t = extractSeries([f], opts).series[0].time!;
    expect(Number.isNaN(t[0])).toBe(true);
    expect(Number.isNaN(t[1])).toBe(true);
    expect(t[2]).toBe(5);
  });

  it('warns when an explicit direction field does not exist', () => {
    const r = extractSeries([frame([speed([1]), dir([2])])], { ...opts, directionField: 'nope' });
    expect(r.warnings.join()).toMatch(/Could not find the direction field "nope"/);
  });

  it('drops the speed role when the same field is picked for both roles', () => {
    const r = extractSeries([frame([speed([1]), dir([2])])], { ...opts, speedField: 'dir', directionField: 'dir' });
    expect(r.status).toBe('no-fields');
  });

  it('takes the time from the direction frame when only that has one', () => {
    const a = frame([speed([1, 2])]);
    const b = frame([time([10, 20]), dir([5, 6])]);
    expect(Array.from(extractSeries([a, b], opts).series[0].time!)).toEqual([10, 20]);
  });

  it('reports a detected direction when speed is missing', () => {
    const r = extractSeries([frame([dir([1]), { name: 'foo', values: [2] }])], opts);
    expect(r.message).toMatch(/Detected: direction "dir"/);
    expect(r.message).toMatch(/Could not find a speed field/);
  });

  it('treats fields with unreadable values as empty', () => {
    const f = frame([speed([1]), dir([2])]);
    (f.fields[0] as { values: unknown }).values = { notAVector: true };
    (f.fields[1] as { values: unknown }).values = undefined;
    expect(extractSeries([f], opts).series[0].speedMs).toHaveLength(0);
  });

  it('survives a display name function that throws', () => {
    const r = extractSeries([frame([speed([1]), dir([2])])], opts, () => {
      throw new Error('boom');
    });
    expect(r.status).toBe('ok');
    expect(r.speedFieldName).toBe('speed');
  });
});

describe('join edge cases', () => {
  it('takes the lower neighbour when it is nearer', () => {
    const result = joinSides(
      { length: 2, time: Float64Array.from([0, 3000]), keys: new Map() },
      { length: 2, time: Float64Array.from([0, 10_000]), keys: new Map() }
    );
    expect(result.a).toEqual([0, 1]);
    expect(result.b).toEqual([0, 0]);
  });
});

describe('label layout edge cases', () => {
  it('falls back to four compass labels when even those overlap', () => {
    expect(layoutLabels({ radius: -15, innerRadius: 0, fontPx: 10, rings: [], language: 'en' }).compass).toHaveLength(
      4
    );
  });
});

describe('option edge cases', () => {
  it.each([Infinity, NaN, 'x', null, {}])('ignores the ring label angle %p', (value) => {
    expect(normalizeOptions({ ringLabelAngle: value }).options.ringLabelAngle).toBeUndefined();
  });

  it('keeps a finite ring label angle', () => {
    expect(normalizeOptions({ ringLabelAngle: 30 }).options.ringLabelAngle).toBe(30);
  });
});

describe('pipeline failures', () => {
  const throwingFrames = (thrown: unknown) =>
    new Proxy([frame([speed([1]), dir([1])])], {
      get(target, property, receiver) {
        if (property === 'filter') {
          throw thrown;
        }
        return Reflect.get(target, property, receiver);
      },
    });

  it('reports an Error as unexpected error', () => {
    const a = analyze(throwingFrames(new Error('boom')), {});
    expect(a.status).toBe('error');
    expect(a.message).toBe('Unexpected error: boom');
  });

  it('reports a non-Error as unexpected error', () => {
    expect(analyze(throwingFrames('text'), {}).message).toBe('Unexpected error: text');
  });
});

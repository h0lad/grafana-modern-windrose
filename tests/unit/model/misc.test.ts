import { bin } from '../../../src/model/bin';
import { buildClasses } from '../../../src/model/classes';
import {
  CLASS_COLOR_COUNT,
  DARK_STOPS,
  LIGHT_STOPS,
  blueRamp,
  customRamp,
  equalLightnessRamp,
  hexToRgb,
  oklabToHex,
  rgbToOklab,
} from '../../../src/model/colors';
import { mapOperatoOptions, migrateOptions } from '../../../src/model/migrate';
import { normalizeOptions } from '../../../src/model/options';
import { summarize } from '../../../src/model/summary';
import { formatPercent, niceStep, radialScale } from '../../../src/model/ticks';
import { DEFAULT_OPTIONS, OPTIONS_VERSION } from '../../../src/types';

describe('radialScale', () => {
  it('picks nice steps with at most 5 rings for many maxima', () => {
    for (let max = 0.3; max <= 100; max *= 1.07) {
      const s = radialScale(max);
      expect(s.rings.length).toBeLessThanOrEqual(5);
      expect(s.max).toBeGreaterThanOrEqual(max - 1e-9);
      const mantissa = s.step / Math.pow(10, Math.floor(Math.log10(s.step) + 1e-9));
      expect([1, 2, 2.5, 5]).toContain(Math.round(mantissa * 1000) / 1000);
    }
  });

  it('uses 3 to 5 rings from 1 % upwards', () => {
    for (let max = 1; max <= 100; max *= 1.05) {
      const count = radialScale(max).rings.length;
      expect(count).toBeGreaterThanOrEqual(3);
      expect(count).toBeLessThanOrEqual(5);
    }
  });

  it.each([
    [7, 2, 4],
    [10, 2, 5],
    [12, 2.5, 5],
    [2.4, 0.5, 5],
    [3.6, 1, 4],
    [100, 20, 5],
  ])('maximum %p gives step %p with %p rings', (max, step, count) => {
    const s = radialScale(max);
    expect(s.step).toBe(step);
    expect(s.rings).toHaveLength(count);
  });

  it('still returns rings for empty data', () => {
    expect(radialScale(0).rings.length).toBeGreaterThan(0);
    expect(radialScale(NaN).max).toBeGreaterThan(0);
  });

  it('honours a fixed maximum', () => {
    const s = radialScale(3, 20);
    expect(s.fixed).toBe(true);
    expect(s.max).toBe(20);
    expect(s.rings[s.rings.length - 1]).toBeLessThanOrEqual(20);
  });

  it.each([0, -5, NaN, Infinity, undefined])('ignores the invalid fixed maximum %p', (value) => {
    expect(radialScale(7, value as number).fixed).toBe(false);
  });

  it('caps a fixed maximum at 100 %', () => expect(radialScale(1, 500).max).toBe(100));
  it('falls back for absurdly large maxima', () => expect(niceStep(1e9)).toBe(20));
  it('formats percentages', () => {
    expect(formatPercent(12.34)).toBe('12.3');
    expect(formatPercent(5)).toBe('5');
    expect(formatPercent(NaN)).toBe('–');
  });
});

describe('summarize', () => {
  const classes = buildClasses(DEFAULT_OPTIONS, 'm/s');
  const makeSeries = (speed: number[], dir: number[]) => ({
    name: 's',
    speedMs: Float64Array.from(speed),
    dir: Float64Array.from(dir),
    unit: 'm/s' as const,
  });
  const params = {
    sectors: 16,
    convention: 'from' as const,
    calmThreshold: 0.5,
    calmDisplay: 'center' as const,
    classes: classes.classes,
  };

  it('computes the summary statistics', () => {
    const s = summarize(bin([makeSeries([0.1, 2, 4, NaN, 6], [0, 90, 90, 0, NaN])], undefined, params));
    expect(s.rows).toBe(5);
    expect(s.valid).toBe(4);
    expect(s.calm).toBe(1);
    expect(s.invalidSpeed).toBe(1);
    expect(s.missingDirection).toBe(1);
    expect(s.calmPct).toBeCloseTo(100 / 3, 6);
    expect(s.meanMs).toBeCloseTo((0.1 + 2 + 4 + 6) / 4, 10);
    expect(s.maxMs).toBe(6);
    expect(s.prevailing?.indices).toEqual([4]);
    expect(s.prevailing?.pct).toBeCloseTo(200 / 3, 6);
  });

  it('keeps every equally frequent prevailing sector', () => {
    expect(summarize(bin([makeSeries([5, 5, 5], [180, 90, 270])], undefined, params)).prevailing?.indices).toEqual([
      4, 8, 12,
    ]);
    expect(summarize(bin([makeSeries([5, 5], [350, 10])], undefined, params)).prevailing?.indices).toEqual([0]);
  });

  it('handles empty data', () => {
    const s = summarize(bin([], undefined, params));
    expect(s.prevailing).toBeUndefined();
    expect(Number.isNaN(s.meanMs)).toBe(true);
    expect(s.calmPct).toBe(0);
  });
});

describe('colors', () => {
  it('round-trips every stop through OKLab', () => {
    for (const hex of [...LIGHT_STOPS, ...DARK_STOPS]) {
      expect(oklabToHex(rgbToOklab(hexToRgb(hex)))).toBe(hex);
    }
  });

  it('generates ramps with exact endpoints and equal lightness steps', () => {
    for (const isDark of [false, true]) {
      const stops = isDark ? DARK_STOPS : LIGHT_STOPS;
      for (const count of [2, 4, CLASS_COLOR_COUNT, 13]) {
        const ramp = blueRamp(count, isDark);
        expect(ramp).toHaveLength(count);
        expect(ramp[0]).toBe(stops[0]);
        expect(ramp[count - 1]).toBe(stops[stops.length - 1]);
        expect(new Set(ramp).size).toBe(count);
        const lightness = ramp.map((hex) => rgbToOklab(hexToRgb(hex))[0]);
        const steps = lightness.slice(1).map((value, i) => Math.abs(value - lightness[i]));
        steps.forEach((step) => expect(step).toBeCloseTo(steps[0], 2));
      }
    }
  });

  it('keeps the seven-class ramp valid for the ordinal palette checker (ΔL >= 0.06)', () => {
    for (const isDark of [false, true]) {
      const lightness = blueRamp(CLASS_COLOR_COUNT, isDark).map((hex) => rgbToOklab(hexToRgb(hex))[0]);
      lightness.slice(1).forEach((value, i) => expect(Math.abs(value - lightness[i])).toBeGreaterThanOrEqual(0.06));
    }
  });

  it('handles edge counts', () => {
    expect(blueRamp(0, false)).toEqual([]);
    expect(blueRamp(-3, true)).toEqual([]);
    expect(blueRamp(1, false)).toEqual([LIGHT_STOPS[0]]);
    expect(equalLightnessRamp(LIGHT_STOPS, 2.9)).toHaveLength(2);
  });

  it('handles stops with equal lightness', () => {
    expect(equalLightnessRamp(['#336699', '#336699'], 3)).toEqual(['#336699', '#336699', '#336699']);
  });

  it('interpolates custom endpoints in OKLab and keeps them exact', () => {
    const ramp = customRamp('#112233', '#ddeeff', 7);
    expect(ramp).toHaveLength(7);
    expect(ramp[0]).toBe('#112233');
    expect(ramp[6]).toBe('#ddeeff');
    expect(new Set(ramp).size).toBe(7);
    expect(customRamp('#112233', '#ddeeff', 0)).toEqual([]);
    expect(customRamp('#112233', '#ddeeff', -2)).toEqual([]);
    expect(customRamp('#112233', '#ddeeff', 1)).toEqual(['#112233']);
    expect(customRamp('#336699', '#336699', 4)).toEqual(['#336699', '#336699', '#336699', '#336699']);
  });
});

describe('normalizeOptions', () => {
  it('fills defaults for missing or garbage input', () => {
    for (const raw of [undefined, null, {}, 5, 'x', []]) {
      const r = normalizeOptions(raw);
      expect(r.options).toEqual({ ...DEFAULT_OPTIONS, maxGap: undefined, radialMax: undefined });
      expect(r.warnings).toEqual([]);
    }
  });

  it('repairs invalid values and warns', () => {
    const r = normalizeOptions({
      sectors: 7,
      calmThreshold: -1,
      radialMax: -3,
      classMode: 'zzz',
      legendPlacement: 5,
      ringLabelAngle: 'x',
      classStep: 0,
      classCount: 'abc',
      maxGap: -1,
      speedField: 5,
    });
    expect(r.options.sectors).toBe(16);
    expect(r.options.calmThreshold).toBe(0.5);
    expect(r.options.radialMax).toBeUndefined();
    expect(r.options.classMode).toBe('beaufort');
    expect(r.options.legendPlacement).toBe('right');
    expect(r.options.ringLabelAngle).toBeUndefined();
    expect(r.options.classStep).toBe(2);
    expect(r.options.classCount).toBe(6);
    expect(r.options.maxGap).toBeUndefined();
    expect(r.options.speedField).toBe('');
    expect(r.warnings.join()).toMatch(/sector count 7/);
    expect(r.warnings.join()).toMatch(/radial maximum/);
    expect(r.warnings.join()).toMatch(/calm threshold/);
  });

  it('repairs invalid custom palette colors and warns', () => {
    const r = normalizeOptions({ paletteLow: 'red', paletteHigh: '#12345z' });
    expect(r.options.paletteLow).toBe(DEFAULT_OPTIONS.paletteLow);
    expect(r.options.paletteHigh).toBe(DEFAULT_OPTIONS.paletteHigh);
    expect(r.options.palette).toBe('blue');
    expect(r.warnings).toEqual([
      `The low speed color red is not a valid 6-digit hex color. Using ${DEFAULT_OPTIONS.paletteLow} instead.`,
      `The high speed color #12345z is not a valid 6-digit hex color. Using ${DEFAULT_OPTIONS.paletteHigh} instead.`,
    ]);
    expect(normalizeOptions({ paletteLow: '#AABBCC', paletteHigh: '#123456' }).warnings).toEqual([]);
  });

  it('accepts the custom palette mode', () => {
    const r = normalizeOptions({ palette: 'custom', paletteLow: '#AABBCC', paletteHigh: '#123456' });
    expect(r.options).toMatchObject({ palette: 'custom', paletteLow: '#AABBCC', paletteHigh: '#123456' });
    expect(r.warnings).toEqual([]);
  });

  it('keeps valid values and accepts numeric strings for numbers', () => {
    const r = normalizeOptions({ sectors: '8', radialMax: '25', calmThreshold: '1', classCount: 3.7 });
    expect(r.options.sectors).toBe(8);
    expect(r.options.radialMax).toBe(25);
    expect(r.options.calmThreshold).toBe(1);
    expect(r.options.classCount).toBe(3);
    expect(normalizeOptions({ sectors: 36, calmThreshold: 0, radialMax: 0, classCount: 0.2 }).options).toMatchObject({
      sectors: 36,
      calmThreshold: 0,
      classCount: 6,
    });
    expect(normalizeOptions({ radialMax: 0 }).warnings).toEqual([]);
  });
});

describe('migration', () => {
  it('stamps the options version and keeps values', () => {
    const o = migrateOptions({ sectors: 8, speedField: 'ws' });
    expect(o.optionsVersion).toBe(OPTIONS_VERSION);
    expect(o.sectors).toBe(8);
    expect(o.speedField).toBe('ws');
    expect(migrateOptions(undefined).sectors).toBe(16);
  });

  it('maps operato options', () => {
    expect(
      mapOperatoOptions({ petalsPer90Deg: 4, speedBucketsCount: 5, speedBucketsSize: 3, windSpeedUnit: 'kmh' })
    ).toEqual({ sectors: 16, classMode: 'equal', classStep: 3, classCount: 5, inputUnit: 'km/h' });
    expect(mapOperatoOptions({ petalsPer90Deg: 2, windSpeedUnit: 'ms' })).toEqual({ sectors: 8, inputUnit: 'm/s' });
    expect(mapOperatoOptions({ petalsPer90Deg: 5 })).toEqual({});
    expect(mapOperatoOptions({ windSpeedUnit: 'kn' }).inputUnit).toBe('kn');
    expect(mapOperatoOptions({ windSpeedUnit: 'mph' }).inputUnit).toBe('mph');
    expect(mapOperatoOptions(undefined)).toEqual({});
    expect(mapOperatoOptions('x')).toEqual({});
  });

  it('never throws on hostile input', () => {
    const hostileOperato = {
      get petalsPer90Deg(): number {
        throw new Error('boom');
      },
    };
    expect(mapOperatoOptions(hostileOperato)).toEqual({});
    const hostileOptions = {
      get sectors(): number {
        throw new Error('boom');
      },
    };
    expect(migrateOptions(hostileOptions).sectors).toBe(16);
  });
});

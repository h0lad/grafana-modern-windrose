import type { ClassOptions } from '../../../src/model/classes';
import {
  MAX_CLASS_COUNT,
  buildClasses,
  classCompactLabel,
  classIndexOf,
  classLabel,
  parseBreaks,
} from '../../../src/model/classes';

const base: ClassOptions = {
  classMode: 'beaufort',
  customBreaks: '0,2,5,10,20',
  classStep: 2,
  classCount: 4,
  calmThreshold: 0.5,
  calmDisplay: 'center',
};

describe('parseBreaks', () => {
  it('accepts valid breaks', () => expect(parseBreaks('0,2,5,10,20')).toEqual({ ok: true, breaks: [0, 2, 5, 10, 20] }));
  it('accepts spaces and decimals', () => expect(parseBreaks(' 1.5 , 3 ')).toEqual({ ok: true, breaks: [1.5, 3] }));
  it.each(['a,,3', '5,2', '-1,4', '', '  ', '1,1', '1,x', '1e999', undefined, 5, '1;2'])('rejects %p', (input) =>
    expect(parseBreaks(input).ok).toBe(false)
  );
  it.each([
    ['a,,3', /not a number/],
    ['5,2', /strictly increasing/],
    ['-1,4', /negative/],
    ['', /no breaks/],
    ['1e999', /not a finite number/],
  ])('explains why %p is rejected', (input, reason) => {
    const parsed = parseBreaks(input);
    expect(parsed.ok === false && parsed.reason).toMatch(reason);
  });
});

describe('beaufort classes', () => {
  const classSet = buildClasses(base, 'm/s');

  it('has seven fixed classes with an open top class', () => {
    expect(classSet.classes).toHaveLength(MAX_CLASS_COUNT);
    expect(classSet.classes.map((c) => c.lowerMs)).toEqual([0.5, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2]);
    expect(classSet.classes[6].upperMs).toBe(Infinity);
    expect(classSet.classes.map((c) => c.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('assigns exact bounds to the upper class', () => {
    expect(classIndexOf(3.4, classSet.classes)).toBe(1);
    expect(classIndexOf(3.399, classSet.classes)).toBe(0);
    expect(classIndexOf(0.5, classSet.classes)).toBe(0);
    expect(classIndexOf(17.2, classSet.classes)).toBe(6);
    expect(classIndexOf(140, classSet.classes)).toBe(6);
    expect(classIndexOf(0.1, classSet.classes)).toBe(0);
  });

  it('labels classes with range and Beaufort text', () => {
    expect(classLabel(classSet.classes[0], 'm/s')).toBe('0.5–3.4 m/s · Bft 1–2');
    expect(classLabel(classSet.classes[1], 'm/s')).toBe('3.4–5.5 m/s · Bft 3');
    expect(classLabel(classSet.classes[6], 'm/s')).toBe('≥ 17.2 m/s · Bft 8+');
    expect(classLabel(classSet.classes[1], 'km/h')).toBe('12–20 km/h · Bft 3');
    expect(classLabel(classSet.classes[1], 'bft')).toBe('Bft 3');
  });

  it('starts at the calm threshold when it is above 0.5', () => {
    expect(buildClasses({ ...base, calmThreshold: 1 }, 'm/s').classes[0].lowerMs).toBe(1);
    expect(buildClasses({ ...base, calmThreshold: 0.2 }, 'm/s').classes[0].lowerMs).toBe(0.5);
  });

  it('starts at zero when calms are excluded', () => {
    const excluded = buildClasses({ ...base, calmDisplay: 'exclude' }, 'm/s');
    expect(excluded.classes[0].lowerMs).toBe(0);
    expect(classLabel(excluded.classes[0], 'm/s')).toBe('0–3.4 m/s · Bft 1–2');
  });

  it('forces Beaufort classes for the Beaufort display unit', () => {
    const forced = buildClasses({ ...base, classMode: 'custom' }, 'bft');
    expect(forced.mode).toBe('beaufort');
    expect(forced.notes.join()).toMatch(/Beaufort/);
    expect(buildClasses(base, 'bft').notes).toEqual([]);
  });

  it('labels classes without Beaufort text by range in Beaufort display', () => {
    const custom = buildClasses({ ...base, classMode: 'custom' }, 'm/s');
    expect(classLabel(custom.classes[1], 'bft')).toBe('2–5 m/s');
  });
});

describe('Beaufort labels in other units use the conventional rounded table', () => {
  const classSet = buildClasses(base, 'm/s');
  it.each([
    ['km/h', ['2–12', '12–20', '20–29', '29–39', '39–50', '50–62', '≥ 62']],
    ['kn', ['1–7', '7–11', '11–17', '17–22', '22–28', '28–34', '≥ 34']],
    ['mph', ['1–8', '8–13', '13–19', '19–25', '25–32', '32–39', '≥ 39']],
    ['m/s', ['0.5–3.4', '3.4–5.5', '5.5–8', '8–10.8', '10.8–13.9', '13.9–17.2', '≥ 17.2']],
  ] as const)('labels classes in %s', (unit, ranges) => {
    const texts = ['Bft 1–2', 'Bft 3', 'Bft 4', 'Bft 5', 'Bft 6', 'Bft 7', 'Bft 8+'];
    const labels = classSet.classes.map((c) => classLabel(c, unit));
    expect(labels).toEqual(ranges.map((range, i) => `${range} ${unit} · ${texts[i]}`));
    expect(classSet.classes.map((c) => classCompactLabel(c, unit))).toEqual(texts);
  });

  it('rounds a raised calm threshold to the unit precision', () => {
    const raised = buildClasses({ ...base, calmThreshold: 1 }, 'm/s');
    expect(classLabel(raised.classes[0], 'km/h')).toBe('4–12 km/h · Bft 1–2');
  });

  it('keeps user supplied bounds of custom classes unrounded', () => {
    const custom = buildClasses({ ...base, classMode: 'custom', customBreaks: '0,12.5,30' }, 'km/h');
    expect(custom.classes.map((c) => classLabel(c, 'km/h'))).toEqual(['0–12.5 km/h', '12.5–30 km/h', '≥ 30 km/h']);
  });
});

describe('custom classes', () => {
  const custom = { ...base, classMode: 'custom' as const };

  it('builds classes from breaks in the display unit', () => {
    const classSet = buildClasses(custom, 'km/h');
    expect(classSet.mode).toBe('custom');
    expect(classSet.classes).toHaveLength(5);
    expect(classSet.classes[1].lowerMs).toBeCloseTo(2 / 3.6, 12);
    expect(classSet.classes[4].upperMs).toBe(Infinity);
  });

  it('prepends a zero lower bound', () => {
    expect(buildClasses({ ...custom, customBreaks: '3,6' }, 'm/s').classes.map((c) => c.lowerMs)).toEqual([0, 3, 6]);
  });

  it('puts exact break values in the upper class after unit conversion', () => {
    const kmh = buildClasses({ ...custom, customBreaks: '0,10' }, 'km/h');
    expect(classIndexOf(10 / 3.6, kmh.classes)).toBe(1);
    const mph = buildClasses({ ...custom, customBreaks: '0,10' }, 'mph');
    expect(classIndexOf(10 * 0.44704, mph.classes)).toBe(1);
  });

  it('falls back to Beaufort with a warning for invalid breaks', () => {
    const classSet = buildClasses({ ...custom, customBreaks: '5,2' }, 'm/s');
    expect(classSet.mode).toBe('beaufort');
    expect(classSet.warnings[0]).toMatch(/custom class breaks/);
  });

  it('merges classes beyond seven into an open top class with a note', () => {
    const classSet = buildClasses({ ...custom, customBreaks: '0,1,2,3,4,5,6,7,8,9' }, 'm/s');
    expect(classSet.classes).toHaveLength(MAX_CLASS_COUNT);
    expect(classSet.classes[6].lowerMs).toBe(6);
    expect(classSet.classes[6].upperMs).toBe(Infinity);
    expect(classSet.notes[0]).toMatch(/merged into one class/);
    expect(buildClasses({ ...custom, customBreaks: '0,1,2,3,4,5,6' }, 'm/s').notes).toEqual([]);
  });
});

describe('equal classes', () => {
  const equal = { ...base, classMode: 'equal' as const };

  it('builds n classes of fixed width with an open top', () => {
    const classSet = buildClasses({ ...equal, classStep: 3, classCount: 4 }, 'm/s');
    expect(classSet.classes.map((c) => c.lowerMs)).toEqual([0, 3, 6, 9]);
    expect(classSet.classes[3].upperMs).toBe(Infinity);
    expect(classLabel(classSet.classes[3], 'm/s')).toBe('≥ 9 m/s');
    expect(classLabel(classSet.classes[1], 'm/s')).toBe('3–6 m/s');
  });

  it('repairs an invalid step and count', () => {
    const classSet = buildClasses({ ...equal, classStep: -1, classCount: 0 }, 'm/s');
    expect(classSet.classes).toHaveLength(6);
    expect(classSet.classes[1].lowerMs).toBe(2);
    expect(classSet.warnings).toHaveLength(2);
  });

  it('merges huge class counts into seven classes', () => {
    const classSet = buildClasses({ ...equal, classCount: 1e6 }, 'm/s');
    expect(classSet.classes).toHaveLength(MAX_CLASS_COUNT);
    expect(classSet.notes).toHaveLength(1);
  });
});

it('falls back to Beaufort for an unknown class mode', () => {
  const classSet = buildClasses({ ...base, classMode: 'nonsense' as never }, 'm/s');
  expect(classSet.mode).toBe('beaufort');
  expect(classSet.warnings).toHaveLength(1);
});

describe('classCompactLabel', () => {
  it('uses the Beaufort text for Beaufort classes', () => {
    expect(classCompactLabel(buildClasses(base, 'm/s').classes[0], 'm/s')).toBe('Bft 1–2');
  });

  it('uses the range without unit for other classes', () => {
    const classSet = buildClasses({ ...base, classMode: 'custom', customBreaks: '0,2,5' }, 'km/h');
    expect(classSet.classes.map((c) => classCompactLabel(c, 'km/h'))).toEqual(['0–2', '2–5', '≥ 5']);
    expect(classCompactLabel(classSet.classes[0], 'bft')).toBe('0–0.56');
  });
});

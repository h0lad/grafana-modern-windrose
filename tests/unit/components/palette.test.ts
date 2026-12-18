import type { Field } from '@grafana/data';
import { createTheme, getFieldColorModeForField } from '@grafana/data';
import { blueRamp, customRamp } from '../../../src/model/colors';
import { classColors } from '../../../src/components/palette';

jest.mock('@grafana/data', () => {
  const actual = jest.requireActual('@grafana/data');
  return { ...actual, getFieldColorModeForField: jest.fn(actual.getFieldColorModeForField) };
});

const mockedColorMode = getFieldColorModeForField as jest.Mock;
const lightTheme = createTheme({ colors: { mode: 'light' } });
const darkTheme = createTheme({ colors: { mode: 'dark' } });
const fieldWithScheme = (mode: string) =>
  ({ name: 'speed', config: { color: { mode } }, values: [] }) as unknown as Field;

describe('classColors', () => {
  const actualColorMode = mockedColorMode.getMockImplementation()!;

  afterEach(() => mockedColorMode.mockImplementation(actualColorMode));

  it('returns the seven-colour blue ramp by default for both themes', () => {
    expect(classColors(lightTheme, 'blue')).toEqual(blueRamp(7, false));
    expect(classColors(darkTheme, 'blue')).toEqual(blueRamp(7, true));
  });

  it('gives every extended Beaufort class its own ordinal colour', () => {
    for (const theme of [lightTheme, darkTheme]) {
      const colors = classColors(theme, 'blue', undefined, 11);
      expect(colors).toHaveLength(11);
      expect(new Set(colors).size).toBe(11);
    }
  });

  it.each([1, 11])('supports %p classes with a field colour scheme', (count) => {
    const colors = classColors(lightTheme, 'fieldScheme', fieldWithScheme('continuous-GrYlRd'), count);
    expect(colors).toHaveLength(count);
    expect(colors.every((color) => typeof color === 'string' && color.length > 0)).toBe(true);
  });

  it('uses the blue ramp for the field scheme palette without a configured scheme', () => {
    expect(classColors(lightTheme, 'fieldScheme')).toEqual(blueRamp(7, false));
    expect(classColors(lightTheme, 'fieldScheme', { name: 'x', config: {}, values: [] } as unknown as Field)).toEqual(
      blueRamp(7, false)
    );
  });

  it('uses a continuous colour scheme of the field', () => {
    const colors = classColors(lightTheme, 'fieldScheme', fieldWithScheme('continuous-GrYlRd'));
    expect(colors).toHaveLength(7);
    expect(new Set(colors).size).toBe(7);
    expect(colors).not.toEqual(blueRamp(7, false));
  });

  it('falls back for non-continuous schemes', () => {
    expect(classColors(lightTheme, 'fieldScheme', fieldWithScheme('fixed'))).toEqual(blueRamp(7, false));
  });

  it('falls back when the calculator yields invalid colours', () => {
    mockedColorMode.mockReturnValue({ isContinuous: true, getCalculator: () => () => '' });
    expect(classColors(lightTheme, 'fieldScheme', fieldWithScheme('x'))).toEqual(blueRamp(7, false));
  });

  it('falls back when the colour mode lookup throws', () => {
    mockedColorMode.mockImplementation(() => {
      throw new Error('boom');
    });
    expect(classColors(darkTheme, 'fieldScheme', fieldWithScheme('x'))).toEqual(blueRamp(7, true));
  });

  it('treats a missing theme as light', () => {
    expect(classColors(undefined as never, 'blue')).toEqual(blueRamp(7, false));
  });

  it('uses the custom color scale when configured', () => {
    expect(classColors(lightTheme, 'custom', undefined, 7, '#112233', '#ddeeff')).toEqual(
      customRamp('#112233', '#ddeeff', 7)
    );
    expect(classColors(darkTheme, 'custom')).toEqual(customRamp('#84b9f3', '#0e3d7e', 7));
  });

  it('uses the custom scale even when the theme is missing', () => {
    expect(classColors(undefined as never, 'custom', undefined, 3, '#000000', '#ffffff')).toEqual(
      customRamp('#000000', '#ffffff', 3)
    );
  });
});

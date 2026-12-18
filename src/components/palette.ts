import type { Field, GrafanaTheme2 } from '@grafana/data';
import { getFieldColorModeForField } from '@grafana/data';
import { CLASS_COLOR_COUNT, blueRamp, customRamp } from '../model/colors';
import type { PaletteMode } from '../types';
import { DEFAULT_OPTIONS } from '../types';

function schemeColors(field: Field, theme: GrafanaTheme2, count: number): string[] | undefined {
  const mode = getFieldColorModeForField(field);

  if (!mode.isContinuous) {
    return undefined;
  }

  const calculator = mode.getCalculator(field, theme);
  const lastIndex = Math.max(count - 1, 1);
  const colors = Array.from({ length: count }, (_, index) => calculator(0, index / lastIndex));

  return colors.every((color) => typeof color === 'string' && color.length > 0) ? colors : undefined;
}

export function classColors(
  theme: GrafanaTheme2,
  mode: PaletteMode,
  speedField?: Field,
  count = CLASS_COLOR_COUNT,
  low = DEFAULT_OPTIONS.paletteLow,
  high = DEFAULT_OPTIONS.paletteHigh
): string[] {
  if (mode === 'custom') {
    return customRamp(low, high, count);
  }

  const fallback = blueRamp(count, Boolean(theme?.isDark));

  if (mode !== 'fieldScheme' || !speedField?.config?.color?.mode) {
    return fallback;
  }

  try {
    return schemeColors(speedField, theme, count) ?? fallback;
  } catch {
    return fallback;
  }
}

import type { DataFrame, Field } from '@grafana/data';

type FieldSpec = {
  name: string;
  values: unknown[];
  type?: string;
  unit?: string;
  displayName?: string;
  color?: { mode: string };
};

export function frame(fields: FieldSpec[], name?: string): DataFrame {
  const fs = fields.map((s) => {
    const type =
      s.type ??
      (s.values.every((v) => v === null || v === undefined || typeof v === 'number')
        ? 'number'
        : s.values.every((v) => v === null || v === undefined || typeof v === 'string')
          ? 'string'
          : 'other');
    return {
      name: s.name,
      type,
      config: { unit: s.unit, displayName: s.displayName, color: s.color },
      values: s.values,
    } as unknown as Field;
  });
  const length = fs.reduce((m, f) => Math.max(m, (f.values as unknown[]).length), 0);
  return { name, fields: fs, length } as unknown as DataFrame;
}

export const time = (values: number[]): FieldSpec => ({ name: 'time', type: 'time', values });
export const speed = (values: unknown[], unit?: string, name = 'speed'): FieldSpec => ({ name, values, unit });
export const dir = (values: unknown[], name = 'dir'): FieldSpec => ({ name, values });

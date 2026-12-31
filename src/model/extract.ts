import type { DataFrame, Field } from '@grafana/data';
import type { SpeedUnit, WindRoseOptions } from '../types';
import { parseNumeric } from './direction';
import type { JoinSide } from './join';
import { joinSides } from './join';
import { countLabel } from './plural';
import { isVelocityUnitId, resolveInputUnit, toMs, unitFromFieldUnit } from './units';

const TYPE_TIME = 'time';
const TYPE_NUMBER = 'number';
const TYPE_STRING = 'string';
const TYPE_OTHER = 'other';

const DIRECTION_NAME_RE = /dir|direction|richtung|wd\b|winddir/i;
const SPEED_NAME_RE = /speed|wind|gust|böe|boe|ws\b|km\/h|m\/s/i;
const NUMERIC_PROBE_LIMIT = 50;

export type DisplayNameFn = (field: Field, frame: DataFrame, frames: DataFrame[]) => string;

export interface Series {
  name: string;
  speedMs: Float64Array;
  gustMs?: Float64Array;
  dir: Float64Array;
  time?: Float64Array;
  unit: SpeedUnit;
}

export interface Extraction {
  status: 'ok' | 'no-data' | 'no-fields';
  series: Series[];
  notes: string[];
  warnings: string[];
  message?: string;
  speedFieldName?: string;
  directionFieldName?: string;
  speedField?: Field;
  inputUnit: SpeedUnit;
  candidates: { speed: string[]; direction: string[]; all: string[] };
  unjoined: number;
}

interface VectorLike {
  length: number;
  get: (index: number) => unknown;
}

interface FrameInfo {
  frame: DataFrame;
  names: Map<Field, string>;
  time?: Field;
  speed?: Field;
  dir?: Field;
}

type ExtractionOptions = Pick<WindRoseOptions, 'speedField' | 'directionField' | 'inputUnit' | 'seriesMode'> &
  Partial<Pick<WindRoseOptions, 'timeField' | 'gustField' | 'gustDirectionField' | 'gustRose'>>;

function isVectorLike(values: unknown): values is VectorLike {
  const candidate = values as Partial<VectorLike> | null;

  return typeof candidate?.get === 'function' && typeof candidate.length === 'number';
}

function valuesOf(field: Field): ArrayLike<unknown> {
  try {
    const values: unknown = field.values;

    if (Array.isArray(values) || ArrayBuffer.isView(values)) {
      return values as ArrayLike<unknown>;
    }

    if (isVectorLike(values)) {
      return Array.from({ length: values.length }, (_, index) => values.get(index));
    }
  } catch {
    return [];
  }

  return [];
}

const defaultDisplayName: DisplayNameFn = (field) =>
  field.config?.displayName ?? field.state?.displayName ?? field.name;
function displayName(fn: DisplayNameFn, field: Field, frame: DataFrame, frames: DataFrame[]): string {
  try {
    return String(fn(field, frame, frames));
  } catch {
    return field.name;
  }
}

function fieldLength(field: Field): number {
  return valuesOf(field).length;
}

function frameLength(frame: DataFrame): number {
  let length = typeof frame.length === 'number' ? frame.length : 0;

  for (const field of frame.fields) {
    length = Math.max(length, fieldLength(field));
  }

  return length;
}

function isUsableField(field: Field): boolean {
  return field.type === TYPE_NUMBER || field.type === TYPE_STRING || field.type === TYPE_OTHER;
}

function toMillis(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : NaN;
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === 'string') {
    return /^-?\d+$/.test(value.trim()) ? Number(value) : Date.parse(value);
  }

  return NaN;
}

function isDirectionLike(field: Field, name: string): boolean {
  return field.config?.unit === 'degree' || DIRECTION_NAME_RE.test(name) || DIRECTION_NAME_RE.test(field.name);
}

function findExplicit(info: FrameInfo, selectedName: string): Field | undefined {
  if (!selectedName) {
    return undefined;
  }

  return info.frame.fields.find(
    (field) => isUsableField(field) && (field.name === selectedName || info.names.get(field) === selectedName)
  );
}

function uniqueGustField(info: FrameInfo, name: string): Field | undefined {
  const matches = info.frame.fields.filter(
    (field) => isUsableField(field) && name && (field.name === name || info.names.get(field) === name)
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function looksNumeric(field: Field): boolean {
  const values = valuesOf(field);
  const probeLength = Math.min(values.length, NUMERIC_PROBE_LIMIT);

  for (let index = 0; index < probeLength; index += 1) {
    if (parseNumeric(values[index]) !== undefined) {
      return true;
    }
  }

  return false;
}

function isNumberField(field: Field): boolean {
  return field.type === TYPE_NUMBER;
}

function matchesName(info: FrameInfo, field: Field, pattern: RegExp): boolean {
  return pattern.test(String(info.names.get(field))) || pattern.test(field.name);
}

function hasDegreeUnit(field: Field): boolean {
  return field.config?.unit === 'degree';
}

function hasSpeedUnit(field: Field): boolean {
  const unit = field.config?.unit;

  return isVelocityUnitId(unit) || unitFromFieldUnit(unit) !== undefined;
}

function autoDirection(info: FrameInfo, excluded?: Field): Field | undefined {
  const fields = info.frame.fields.filter((field) => field !== info.time && field !== excluded && isUsableField(field));

  return (
    fields.find((field) => hasDegreeUnit(field) && isNumberField(field)) ??
    fields.find((field) => matchesName(info, field, DIRECTION_NAME_RE)) ??
    fields.find((field) => hasDegreeUnit(field) && looksNumeric(field))
  );
}

function autoSpeed(info: FrameInfo, direction: Field | undefined, gust?: Field, bearing?: Field): Field | undefined {
  const fields = info.frame.fields.filter(
    (field) =>
      field !== info.time &&
      isUsableField(field) &&
      field !== direction &&
      field !== gust &&
      field !== bearing &&
      !isDirectionLike(field, String(info.names.get(field)))
  );
  const numberFieldsWithUnit = fields.filter((field) => hasSpeedUnit(field) && isNumberField(field));

  return (
    numberFieldsWithUnit.find((field) => matchesName(info, field, SPEED_NAME_RE)) ??
    numberFieldsWithUnit[0] ??
    fields.find((field) => matchesName(info, field, SPEED_NAME_RE)) ??
    fields.find((field) => hasSpeedUnit(field) && looksNumeric(field))
  );
}

function column(field: Field, length: number, parse: (value: unknown) => number): Float64Array {
  const output = new Float64Array(length);
  const values = valuesOf(field);

  for (let index = 0; index < length; index += 1) {
    output[index] = parse(values[index]);
  }

  return output;
}

function numOrNaN(value: unknown): number {
  return parseNumeric(value) ?? NaN;
}

function timeColumn(field: Field | undefined, length: number): Float64Array | undefined {
  return field ? column(field, length, toMillis) : undefined;
}

function toSide(info: FrameInfo, exclude: Array<Field | undefined>): JoinSide {
  const length = frameLength(info.frame);
  const keys = new Map<string, ArrayLike<unknown>>();

  for (const field of info.frame.fields) {
    if (
      field === info.time ||
      field.type === TYPE_TIME ||
      exclude.includes(field) ||
      !isUsableField(field) ||
      fieldLength(field) === 0
    ) {
      continue;
    }

    keys.set(field.name, valuesOf(field));
  }

  return { length, time: timeColumn(info.time, length), keys };
}

function candidateFieldNames(infos: FrameInfo[]): string[] {
  const names = infos.flatMap((info) => info.frame.fields.filter(isUsableField).map((field) => info.names.get(field)!));

  return [...new Set(names)];
}

function emptyExtraction(): Extraction {
  return {
    status: 'ok',
    series: [],
    notes: [],
    warnings: [],
    inputUnit: 'm/s',
    candidates: { speed: [], direction: [], all: [] },
    unjoined: 0,
  };
}

function frameInfosOf(frames: DataFrame[], displayNameFn: DisplayNameFn, timeField?: string): FrameInfo[] {
  return frames.map((frame) => {
    const names = new Map<Field, string>();

    for (const field of frame.fields) {
      names.set(field, displayName(displayNameFn, field, frame, frames));
    }

    return {
      frame,
      names,
      time:
        (timeField
          ? frame.fields.find((field) => field.name === timeField || names.get(field) === timeField)
          : undefined) ??
        frame.fields.find((field) => /^valid[ _]?time$/i.test(field.name)) ??
        frame.fields.find((field) => field.type === TYPE_TIME) ??
        frame.fields.find((field) => /^(time|timestamp)$/i.test(field.name)),
    };
  });
}

function resolveFields(infos: FrameInfo[], options: ExtractionOptions, result: Extraction): void {
  const explicitSpeedFound = infos.some((info) => findExplicit(info, options.speedField));
  const explicitDirectionFound = infos.some((info) => findExplicit(info, options.directionField));

  if (options.speedField && !explicitSpeedFound) {
    result.warnings.push(`Could not find the speed field "${options.speedField}". Using auto-detection instead.`);
  }

  if (options.directionField && !explicitDirectionFound) {
    result.warnings.push(
      `Could not find the direction field "${options.directionField}". Using auto-detection instead.`
    );
  }

  for (const info of infos) {
    const bearing = findExplicit(info, options.gustDirectionField ?? '');
    info.dir = explicitDirectionFound ? findExplicit(info, options.directionField) : autoDirection(info, bearing);
    info.speed = explicitSpeedFound
      ? findExplicit(info, options.speedField)
      : autoSpeed(info, info.dir, findExplicit(info, options.gustField ?? ''), bearing);

    if (info.speed && info.speed === info.dir) {
      info.speed = undefined;
    }
  }

  if (!explicitSpeedFound && infos.some((info) => info.speed && matchesName(info, info.speed, SPEED_NAME_RE))) {
    for (const info of infos) {
      info.speed = info.speed && matchesName(info, info.speed, SPEED_NAME_RE) ? info.speed : undefined;
    }
  }

  for (const info of infos) {
    if (info.speed) {
      result.candidates.speed.push(info.names.get(info.speed)!);
    }

    if (info.dir) {
      result.candidates.direction.push(info.names.get(info.dir)!);
    }
  }
}

function joinedSamples(
  info: FrameInfo,
  speed: Field,
  dir: Field,
  result: Extraction
): { speedVals: Float64Array; dirVals: Float64Array; time?: Float64Array } {
  const length = Math.min(fieldLength(speed), fieldLength(dir));

  if (fieldLength(speed) !== fieldLength(dir)) {
    result.warnings.push('The speed and direction fields have different lengths, so extra rows are ignored.');
  }

  return {
    speedVals: column(speed, length, numOrNaN),
    dirVals: column(dir, length, numOrNaN),
    time: timeColumn(info.time, length),
  };
}

function joinNote(join: ReturnType<typeof joinSides>): string | undefined {
  if (join.method === 'key') {
    return `Speed and direction frames were joined on ${join.keyNames.map((key) => `"${key}"`).join(', ')}.`;
  }

  if (join.method === 'time') {
    return join.toleranceMs > 0
      ? `Speed and direction frames were joined on time: exact matches first, then the nearest sample within ±${Math.round(join.toleranceMs / 1000)} s.`
      : 'Speed and direction frames were joined on time.';
  }

  return undefined;
}

function joinSeries(
  infos: FrameInfo[],
  result: Extraction,
  joinNotes: Set<string>,
  appendSeries: (
    name: string,
    speedField: Field,
    speedVals: Float64Array,
    dir: Float64Array,
    time?: Float64Array
  ) => void
): void {
  const speedOnlyInfos = infos.filter((info) => info.speed && !info.dir);
  const directionOnlyInfos = infos.filter((info) => !info.speed && info.dir);
  speedOnlyInfos.forEach((speedInfo, index) => {
    const dirInfo = directionOnlyInfos.length === 1 ? directionOnlyInfos[0] : directionOnlyInfos[index];

    if (!dirInfo) {
      return;
    }

    const left = toSide(speedInfo, [speedInfo.speed]);
    const right = toSide(dirInfo, [dirInfo.dir]);
    const join = joinSides(left, right);
    result.warnings.push(...join.warnings);
    result.unjoined += join.unjoined;
    const note = joinNote(join);

    if (note !== undefined) {
      joinNotes.add(note);
    } else {
      joinNotes.add('Speed and direction frames were joined by row position because they share no time or key field.');
    }

    const speedColumn = column(speedInfo.speed!, left.length, numOrNaN);
    const dirColumn = column(dirInfo.dir!, right.length, numOrNaN);
    const length = join.a.length;
    const speedVals = new Float64Array(length);
    const dirVals = new Float64Array(length);
    const time = left.time || right.time ? new Float64Array(length) : undefined;

    for (let index = 0; index < length; index += 1) {
      const leftIndex = join.a[index];
      const rightIndex = join.b[index];
      speedVals[index] = speedColumn[leftIndex];
      dirVals[index] = dirColumn[rightIndex];

      if (time) {
        time[index] = left.time ? left.time[leftIndex] : right.time![rightIndex];
      }
    }

    appendSeries(speedInfo.names.get(speedInfo.speed!)!, speedInfo.speed!, speedVals, dirVals, time);
  });
}

function noFieldsMessage(result: Extraction, infos: FrameInfo[]): string {
  const missing: string[] = [];

  if (!infos.some((info) => info.speed)) {
    missing.push('speed');
  }

  if (!infos.some((info) => info.dir)) {
    missing.push('direction');
  }

  const available = result.candidates.all.length ? ` Available fields: ${result.candidates.all.join(', ')}.` : '';
  const detected = [
    result.candidates.speed.length ? `speed "${result.candidates.speed.join('", "')}"` : '',
    result.candidates.direction.length ? `direction "${result.candidates.direction.join('", "')}"` : '',
  ].filter(Boolean);

  return (
    `Could not find a ${missing.join(' and ')} field.` +
    (detected.length ? ` Detected: ${detected.join(', ')}.` : '') +
    available +
    ' Select the fields in the panel options under Wind Rose > Fields.'
  );
}

export function extractSeries(
  frames: DataFrame[] | undefined,
  options: ExtractionOptions,
  displayNameFn: DisplayNameFn = defaultDisplayName
): Extraction {
  const result = emptyExtraction();
  const allFrames = (Array.isArray(frames) ? frames : []).filter((frame) => frame && Array.isArray(frame.fields));
  const rows = allFrames.reduce((total, frame) => total + frameLength(frame), 0);

  if (allFrames.length === 0 || rows === 0) {
    result.status = 'no-data';
    result.message = 'No data';

    return result;
  }

  const infos = frameInfosOf(allFrames, displayNameFn, options.timeField);
  if (
    options.timeField &&
    !infos.some(({ time, names }) => time && (time.name === options.timeField || names.get(time) === options.timeField))
  ) {
    result.warnings.push(`Could not find the time field "${options.timeField}". Using auto-detection instead.`);
  }
  result.candidates.all = candidateFieldNames(infos);

  const unitNotes = new Set<string>();
  const appendSeries = (
    name: string,
    speedField: Field,
    speedVals: Float64Array,
    dir: Float64Array,
    time?: Float64Array
  ): void => {
    const resolution = resolveInputUnit(options.inputUnit, speedField.config?.unit);

    if (resolution.note) {
      unitNotes.add(resolution.note);
    }

    const speedMs = new Float64Array(speedVals.length);

    for (let index = 0; index < speedVals.length; index += 1) {
      speedMs[index] = toMs(speedVals[index], resolution.unit);
    }

    if (result.series.length === 0) {
      result.inputUnit = resolution.unit;
      result.speedField = speedField;
    }

    result.series.push({ name, speedMs, dir, time, unit: resolution.unit });
  };

  if (options.gustRose) {
    for (const info of infos) {
      const gust = uniqueGustField(info, options.gustField!);
      const bearing = uniqueGustField(info, options.gustDirectionField!);
      if (
        !gust ||
        !bearing ||
        gust === bearing ||
        gust === info.time ||
        bearing === info.time ||
        bearing === findExplicit(info, options.directionField) ||
        gust === findExplicit(info, options.speedField)
      ) {
        continue;
      }
      const length = fieldLength(gust);
      const angles = column(bearing, length, (value) => {
        const angle = numOrNaN(value);
        return angle >= 0 && angle <= 360 ? angle : NaN;
      });
      appendSeries(info.names.get(gust)!, gust, column(gust, length, numOrNaN), angles, timeColumn(info.time, length));
    }
    if (!result.series.length) {
      result.status = 'no-fields';
      result.message = 'Select separate, uniquely named gust speed and gust direction fields in the same frame.';
    }
    result.notes.push(...unitNotes);
    result.speedFieldName = options.gustField;
    result.directionFieldName = options.gustDirectionField;
    return result;
  }
  resolveFields(infos, options, result);
  for (const info of infos) {
    if (!info.speed || !info.dir) {
      continue;
    }

    const samples = joinedSamples(info, info.speed, info.dir, result);
    appendSeries(info.names.get(info.speed)!, info.speed, samples.speedVals, samples.dirVals, samples.time);
    if (options.gustField) {
      const gust = findExplicit(info, options.gustField);
      if (gust && gust !== info.speed && gust !== info.dir && gust !== info.time) {
        const entry = result.series[result.series.length - 1];
        const unit = options.inputUnit === 'auto' ? (unitFromFieldUnit(gust.config?.unit) ?? entry.unit) : entry.unit;
        entry.gustMs = column(gust, entry.speedMs.length, (value) => toMs(numOrNaN(value), unit));
      }
    }
  }

  const joinNotes = new Set<string>();
  joinSeries(infos, result, joinNotes, appendSeries);
  result.notes.push(...joinNotes, ...unitNotes);

  if (result.unjoined > 0) {
    const verb = result.unjoined === 1 ? 'was' : 'were';
    result.warnings.push(
      `${countLabel(result.unjoined, 'speed sample')} had no matching direction sample and ${verb} dropped.`
    );
  }

  if (result.series.length === 0) {
    result.status = 'no-fields';
    result.message = noFieldsMessage(result, infos);
  }

  result.speedFieldName = result.candidates.speed[0];
  result.directionFieldName = result.candidates.direction[0];

  return result;
}

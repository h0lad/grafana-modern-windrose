import type { CompassLabels, DirectionConvention } from '../types';

const COMPASS_POINTS_EN = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

const COMPASS_POINTS_DE = [
  'N',
  'NNO',
  'NO',
  'ONO',
  'O',
  'OSO',
  'SO',
  'SSO',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

export function parseNumeric(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }

  if (typeof value === 'string') {
    const text = value.trim();

    if (text === '') {
      return undefined;
    }

    const parsed = Number(text);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

export function normalizeDirection(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

export function applyConvention(degrees: number, convention: DirectionConvention): number {
  return normalizeDirection(convention === 'to' ? degrees + 180 : degrees);
}

export function sectorIndex(degrees: number, sectorCount: number): number {
  const sectorWidth = 360 / sectorCount;

  return Math.floor((degrees + sectorWidth / 2) / sectorWidth) % sectorCount;
}

export function sectorCenter(index: number, sectorCount: number): number {
  return (index * 360) / sectorCount;
}

export function sectorRange(index: number, sectorCount: number): [number, number] {
  const sectorWidth = 360 / sectorCount;
  const center = index * sectorWidth;

  return [normalizeDirection(center - sectorWidth / 2), normalizeDirection(center + sectorWidth / 2)];
}

export function compassName(index16: number, labels: CompassLabels): string {
  const points = labels === 'de' ? COMPASS_POINTS_DE : COMPASS_POINTS_EN;

  return points[((index16 % 16) + 16) % 16];
}

function formatDegrees(degrees: number): string {
  return String(Math.round(degrees * 100) / 100);
}

export function sectorName(index: number, sectorCount: number, labels: CompassLabels): string {
  if (sectorCount === 4 || sectorCount === 8 || sectorCount === 16) {
    return compassName((index * 16) / sectorCount, labels);
  }

  return `${formatDegrees(sectorCenter(index, sectorCount))}°`;
}

export function sectorRangeLabel(index: number, sectorCount: number): string {
  const [start, end] = sectorRange(index, sectorCount);

  return `${formatDegrees(start)}°–${formatDegrees(end)}°`;
}

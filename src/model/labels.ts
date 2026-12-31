import type { CompassLabels } from '../types';
import { compassName } from './direction';
import { formatPercent } from './ticks';

export const MIN_RING_LABEL_RADIUS = 40;

const CHAR_WIDTH_RATIO = 0.7;
const TEXT_WIDTH_PADDING_PX = 2;
const MIN_GAP_PX = 4;
const LINE_HEIGHT_RATIO = 1.2;
const MIN_GAP_RATIO = 0.35;
const RING_LABEL_MARGIN_RATIO = 0.15;
const COMPASS_LABEL_OFFSET_RATIO = 1.1;
const COMPASS_LABEL_COUNTS = [16, 8, 4];
const COMPASS_STEPS_PER_QUARTER = 4;
const ANGLE_TOLERANCE_DEGREES = 1e-6;
const WEIGHT_PRECISION = 1e9;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlacedLabel {
  text: string;
  x: number;
  y: number;
  box: Box;
}

export interface CompassLabel extends PlacedLabel {
  degrees: number;
  major: boolean;
}

export interface RingInput {
  value: number;
  radius: number;
}

export interface LabelLayoutInput {
  radius: number;
  innerRadius: number;
  fontPx: number;
  rings: RingInput[];
  language: CompassLabels;
  ringLabelAngle?: number;
  sectorWeights?: number[];
}

export interface LabelLayout {
  compass: CompassLabel[];
  ringAngle: number;
  rings: PlacedLabel[];
}

interface ScoredAngle {
  angle: number;
  weight: number;
  distance: number;
}

export function minimumGap(fontPx: number): number {
  return Math.max(MIN_GAP_PX, fontPx * MIN_GAP_RATIO);
}

export function boxesOverlap(first: Box, second: Box, gap: number): boolean {
  const horizontalConflict = Math.abs(first.x - second.x) < (first.width + second.width) / 2 + gap;
  const verticalConflict = Math.abs(first.y - second.y) < (first.height + second.height) / 2 + gap;

  return horizontalConflict && verticalConflict;
}

export function boxIntersectsCircle(box: Box, radius: number): boolean {
  const nearestX = Math.max(box.x - box.width / 2, Math.min(0, box.x + box.width / 2));
  const nearestY = Math.max(box.y - box.height / 2, Math.min(0, box.y + box.height / 2));

  return Math.hypot(nearestX, nearestY) < radius;
}

function placeLabel(text: string, x: number, y: number, fontPx: number): PlacedLabel {
  return {
    text,
    x,
    y,
    box: {
      x,
      y,
      width: text.length * fontPx * CHAR_WIDTH_RATIO + TEXT_WIDTH_PADDING_PX,
      height: fontPx * LINE_HEIGHT_RATIO + TEXT_WIDTH_PADDING_PX,
    },
  };
}

function polar(radius: number, degrees: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;

  return [radius * Math.sin(radians), -radius * Math.cos(radians)];
}

function compassLabelsFor(count: number, input: LabelLayoutInput): CompassLabel[] {
  const stepDegrees = 360 / count;
  const labelRadius = input.radius + input.fontPx * COMPASS_LABEL_OFFSET_RATIO;

  return Array.from({ length: count }, (_, index) => {
    const degrees = index * stepDegrees;
    const text = compassName((index * 16) / count, input.language);
    const [x, y] = polar(labelRadius + (text.length === 3 ? input.fontPx * 0.35 : 0), degrees);
    const placed = placeLabel(text, x, y, input.fontPx);

    return { ...placed, degrees, major: degrees % 90 === 0 };
  });
}

function anyOverlap(labels: PlacedLabel[], gap: number): boolean {
  return labels.some((label, index) =>
    labels.slice(index + 1).some((other) => boxesOverlap(label.box, other.box, gap))
  );
}

export function ringAngleFor(compassCount: number): number {
  const stepDegrees = 360 / compassCount;

  return stepDegrees * (compassCount / COMPASS_STEPS_PER_QUARTER - 0.5);
}

function angularDistance(firstAngle: number, secondAngle: number): number {
  const difference = (((firstAngle - secondAngle) % 360) + 360) % 360;

  return Math.min(difference, 360 - difference);
}

function weightAtAngle(weights: number[], degrees: number): number {
  const sectorWidth = 360 / weights.length;
  let total = 0;

  for (let index = 0; index < weights.length; index += 1) {
    const center = index * sectorWidth;

    if (angularDistance(degrees, center) <= sectorWidth / 2 + ANGLE_TOLERANCE_DEGREES) {
      total += weights[index];
    }
  }

  return total;
}

function scoredAngles(compassCount: number, sectorWeights: number[] | undefined): number[] {
  const step = 360 / compassCount;
  const preferred = ringAngleFor(compassCount);
  const weights = sectorWeights ?? [];
  const candidates: ScoredAngle[] = Array.from({ length: compassCount }, (_, index) => {
    const angle = index * step + step / 2;

    return {
      angle,
      weight: weights.length > 0 ? Math.round(weightAtAngle(weights, angle) * WEIGHT_PRECISION) : 0,
      distance: angularDistance(angle, preferred),
    };
  });

  return candidates
    .sort((left, right) => left.weight - right.weight || left.distance - right.distance || left.angle - right.angle)
    .map((candidate) => candidate.angle);
}

export function chooseRingAngle(compassCount: number, sectorWeights: number[]): number {
  return scoredAngles(compassCount, sectorWeights)[0];
}

function placeRingLabels(input: LabelLayoutInput, compass: CompassLabel[], angle: number): PlacedLabel[] {
  const gap = minimumGap(input.fontPx);
  const kept: PlacedLabel[] = [];
  const outerToInner = [...input.rings].sort((first, second) => second.radius - first.radius);
  const radians = (angle * Math.PI) / 180;

  for (const ring of outerToInner) {
    const text = `${formatPercent(ring.value)} %`;
    const size = placeLabel(text, 0, 0, input.fontPx).box;
    const radialExtent =
      (size.width / 2) * Math.abs(Math.sin(radians)) +
      (size.height / 2) * Math.abs(Math.cos(radians)) +
      input.fontPx * RING_LABEL_MARGIN_RATIO;
    const [x, y] = polar(ring.radius - radialExtent, angle);
    const label = placeLabel(text, x, y, input.fontPx);
    const blocked =
      boxIntersectsCircle(label.box, input.innerRadius + gap) ||
      compass.some((other) => boxesOverlap(label.box, other.box, gap)) ||
      kept.some((other) => boxesOverlap(label.box, other.box, gap));

    if (!blocked) {
      kept.push(label);
    }
  }

  return kept;
}

function keepsOutermostRing(rings: PlacedLabel[], outermostRadius: number, fontPx: number): boolean {
  return rings.some((label) => Math.hypot(label.x, label.y) > outermostRadius - fontPx * 3);
}

export function layoutLabels(input: LabelLayoutInput): LabelLayout {
  const gap = minimumGap(input.fontPx);
  const candidates = COMPASS_LABEL_COUNTS.map((count) => compassLabelsFor(count, input));
  const compass = candidates.find((labels) => !anyOverlap(labels, gap)) ?? candidates[candidates.length - 1];
  const angles =
    input.ringLabelAngle === undefined ? scoredAngles(compass.length, input.sectorWeights) : [input.ringLabelAngle];

  if (input.radius < MIN_RING_LABEL_RADIUS || input.rings.length === 0) {
    return { compass, ringAngle: angles[0], rings: [] };
  }

  const outermostRadius = Math.max(...input.rings.map((ring) => ring.radius));
  const placements = angles.map((angle) => ({ angle, rings: placeRingLabels(input, compass, angle) }));
  const available = placements.filter((placement) =>
    keepsOutermostRing(placement.rings, outermostRadius, input.fontPx)
  );
  const weights = input.sectorWeights ?? [];
  const chosen = available.reduce((best, candidate) => {
    const noBusier = !weights.length || weightAtAngle(weights, candidate.angle) <= weightAtAngle(weights, best.angle);
    return noBusier && candidate.rings.length > best.rings.length ? candidate : best;
  }, available[0] ?? placements[0]);

  return { compass, ringAngle: chosen.angle, rings: chosen.rings };
}

import type { SectorInfo } from '../../src/model/describe';
import { describeSector } from '../../src/model/describe';
import type { Analysis } from '../../src/model/pipeline';
import { analyze } from '../../src/model/pipeline';
import type { WindRoseOptions } from '../../src/types';
import { dir, frame, speed, time } from './frames';

export const SAMPLE_SPEEDS = [0.1, 2, 4.5, 9, 30];
export const SAMPLE_DIRECTIONS = [0, 0, 90, 180, 350];

export function sampleFrame(unit: string | undefined = 'velocityms') {
  return frame([time([0, 60_000, 120_000, 180_000, 240_000]), speed(SAMPLE_SPEEDS, unit), dir(SAMPLE_DIRECTIONS)]);
}

export function sampleAnalysis(options: Partial<WindRoseOptions> = {}): Analysis {
  return analyze([sampleFrame()], options);
}

export function sectorInfosOf(analysis: Analysis): SectorInfo[] {
  return Array.from({ length: analysis.options.sectors }, (_, i) =>
    describeSector(analysis, i, analysis.options.compassLabels)
  );
}

import type { ColorInterpolation, SpeedColor } from './model/speedColors';
import { DEFAULT_SPEED_COLORS } from './model/speedColors';

export const OPTIONS_VERSION = 1;

export const ALLOWED_SECTORS = [4, 8, 12, 16, 36] as const;

export type SpeedUnit = 'm/s' | 'km/h' | 'kn' | 'mph';
export type DisplayUnit = SpeedUnit | 'bft';
export type DirectionConvention = 'from' | 'to';
export type CalmDisplay = 'center' | 'exclude';
export type ClassMode = 'beaufort' | 'custom' | 'equal';
export type Weighting = 'samples' | 'time';
export type SeriesMode = 'combine';
export type CompassLabels = 'en' | 'de';
export type LegendPlacement = 'right' | 'bottom' | 'hidden';
export type PaletteMode = 'blue' | 'fieldScheme' | 'custom' | 'speedStops';

export interface WindRoseOptions {
  optionsVersion: number;
  timeField: string;
  speedField: string;
  gustField: string;
  gustDirectionField: string;
  gustRose: boolean;
  directionField: string;
  directionConvention: DirectionConvention;
  sectors: number;
  seriesMode: SeriesMode;
  inputUnit: 'auto' | SpeedUnit;
  displayUnit: 'auto' | DisplayUnit;

  calmThreshold: number;
  calmDisplay: CalmDisplay;
  classMode: ClassMode;
  extendBeaufort: boolean;
  beaufortMax?: number;
  customBreaks: string;
  classStep: number;
  classCount: number;

  weighting: Weighting;
  maxGap?: number;

  radialMode: 'linear' | 'area';
  showMeanDirection: boolean;
  radialMax?: number;
  ringLabelAngle?: number;
  compassLabels: CompassLabels;

  legendPlacement: LegendPlacement;
  showStatistics: boolean;
  showNotes: boolean;
  palette: PaletteMode;
  speedColors: SpeedColor[];
  speedColorInterpolation: ColorInterpolation;
  paletteLow: string;
  paletteHigh: string;
}

export const DEFAULT_OPTIONS: WindRoseOptions = {
  optionsVersion: OPTIONS_VERSION,
  timeField: '',
  speedField: '',
  gustField: '',
  gustDirectionField: '',
  gustRose: false,
  directionField: '',
  directionConvention: 'from',
  sectors: 16,
  seriesMode: 'combine',
  inputUnit: 'auto',
  displayUnit: 'auto',

  calmThreshold: 0.5,
  calmDisplay: 'center',
  classMode: 'beaufort',
  extendBeaufort: false,
  customBreaks: '0,2,5,10,20',
  classStep: 2,
  classCount: 6,

  weighting: 'samples',
  radialMode: 'area',
  showMeanDirection: false,
  compassLabels: 'en',

  legendPlacement: 'right',
  showStatistics: false,
  showNotes: false,
  palette: 'blue',
  speedColors: DEFAULT_SPEED_COLORS,
  speedColorInterpolation: 'steps',
  paletteLow: '#84b9f3',
  paletteHigh: '#0e3d7e',
};

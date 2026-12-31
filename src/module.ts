import { FieldConfigProperty, PanelPlugin } from '@grafana/data';
import { SpeedColorsEditor, SpeedColorValueEditor } from './components/SpeedColorsEditor';
import { WindRosePanel } from './components/WindRosePanel';
import { mapOperatoOptions, migrateOptions } from './model/migrate';
import type { WindRoseOptions } from './types';
import { DEFAULT_OPTIONS } from './types';

const OPERATO_PLUGIN_ID = 'operato-windrose-panel';
const FIELDS = 'Fields';
const WIND = 'Wind rose';
const CLASSES = 'Speed classes';
const WEIGHT = 'Frequency';
const AXIS = 'Axis & labels';
const LEGEND = 'Legend & colors';
function usesStandardClasses(options: WindRoseOptions): boolean {
  return options.palette !== 'speedStops' || options.speedColorInterpolation === 'gradient';
}

export const plugin = new PanelPlugin<WindRoseOptions>(WindRosePanel)
  .setPanelOptions((builder) =>
    builder
      .addFieldNamePicker({
        path: 'timeField',
        name: 'Observation time field',
        description:
          'Use observation timestamps for Grafana’s selected range. Auto prefers valid_time, then a Grafana time field.',
        category: [FIELDS],
        defaultValue: DEFAULT_OPTIONS.timeField,
        settings: { placeholderText: 'Auto-detect', noFieldsMessage: 'No fields found' },
      })
      .addFieldNamePicker({
        path: 'speedField',
        name: 'Speed field',
        description:
          'Leave empty to detect the field automatically. The panel checks for a velocity unit first, then for names such as speed, wind or gust.',
        category: [FIELDS],
        defaultValue: DEFAULT_OPTIONS.speedField,
        settings: { placeholderText: 'Auto-detect', noFieldsMessage: 'No fields found' },
      })
      .addFieldNamePicker({
        path: 'directionField',
        name: 'Direction field',
        description:
          'Leave empty to detect the field automatically. The panel checks for a degree unit first, then for names such as dir, direction or richtung.',
        category: [FIELDS],
        defaultValue: DEFAULT_OPTIONS.directionField,
        settings: { placeholderText: 'Auto-detect', noFieldsMessage: 'No fields found' },
      })
      .addFieldNamePicker({
        path: 'gustField',
        name: 'Gust field (optional)',
        category: [FIELDS],
        description:
          'Separate distribution of reported gusts from the same frame. Use the same input unit as speed. Clear to hide.',
        defaultValue: DEFAULT_OPTIONS.gustField,
        settings: { placeholderText: 'Off', noFieldsMessage: 'No fields found' },
      })
      .addFieldNamePicker({
        path: 'gustDirectionField',
        name: 'Gust direction field',
        category: [FIELDS],
        defaultValue: '',
        description: 'Select the bearing reported for each peak in the same row. Never substitute mean wind direction.',
        settings: { placeholderText: 'No direction', noFieldsMessage: 'No fields found' },
      })
      .addBooleanSwitch({
        path: 'gustRose',
        name: 'Gust rose',
        category: [FIELDS],
        defaultValue: false,
        description:
          'Count reports with their own direction. Each positive peak counts once, including simultaneous reports. Time weighting and ordinary wind statistics are disabled.',
      })
      .addRadio({
        path: 'directionConvention',
        name: 'Direction convention',
        description:
          'Choose From for the meteorological convention (the direction the wind comes from) or To for the direction it blows toward.',
        category: [FIELDS],
        defaultValue: DEFAULT_OPTIONS.directionConvention,
        settings: {
          options: [
            { value: 'from', label: 'From' },
            { value: 'to', label: 'To' },
          ],
        },
      })
      .addSelect({
        path: 'inputUnit',
        name: 'Input speed unit',
        description:
          "Unit of the incoming speed values. Auto uses the field's unit and falls back to m/s if none is set.",
        category: [FIELDS],
        defaultValue: DEFAULT_OPTIONS.inputUnit,
        settings: {
          options: [
            { value: 'auto', label: 'Auto (field unit)' },
            { value: 'm/s', label: 'm/s' },
            { value: 'km/h', label: 'km/h' },
            { value: 'kn', label: 'knots' },
            { value: 'mph', label: 'mph' },
          ],
        },
      })
      .addSelect({
        path: 'displayUnit',
        name: 'Display speed unit',
        category: [WIND],
        defaultValue: DEFAULT_OPTIONS.displayUnit,
        settings: {
          options: [
            { value: 'auto', label: 'Auto (input unit)' },
            { value: 'm/s', label: 'm/s' },
            { value: 'km/h', label: 'km/h' },
            { value: 'kn', label: 'knots' },
            { value: 'mph', label: 'mph' },
            { value: 'bft', label: 'Beaufort' },
          ],
        },
      })
      .addSelect({
        path: 'sectors',
        name: 'Sectors',
        category: [WIND],
        defaultValue: DEFAULT_OPTIONS.sectors,
        settings: {
          options: [4, 8, 12, 16, 36].map((sectorCount) => ({ value: sectorCount, label: String(sectorCount) })),
        },
      })
      .addNumberInput({
        path: 'calmThreshold',
        name: 'Calm threshold (m/s)',
        description:
          'Speeds below this threshold count as calm. Zero speed always counts as calm. The value is in m/s and is shown in the display unit. The WMO reports calm below 1 kn (about 0.5 m/s).',
        category: [WIND],
        defaultValue: DEFAULT_OPTIONS.calmThreshold,
        settings: { min: 0, step: 0.1 },
      })
      .addRadio({
        path: 'calmDisplay',
        name: 'Calms',
        category: [WIND],
        defaultValue: DEFAULT_OPTIONS.calmDisplay,
        settings: {
          options: [
            { value: 'center', label: 'Center circle' },
            { value: 'exclude', label: 'Exclude' },
          ],
        },
      })
      .addRadio({
        path: 'classMode',
        showIf: usesStandardClasses,
        name: 'Class mode',
        category: [CLASSES],
        defaultValue: DEFAULT_OPTIONS.classMode,
        settings: {
          options: [
            { value: 'beaufort', label: 'Beaufort' },
            { value: 'custom', label: 'Custom' },
            { value: 'equal', label: 'Equal' },
          ],
        },
      })
      .addBooleanSwitch({
        path: 'extendBeaufort',
        name: 'Show Beaufort above 8',
        description: 'Shows Bft 8 to 12 as separate classes instead of one combined Bft 8+ class.',
        category: [CLASSES],
        defaultValue: DEFAULT_OPTIONS.extendBeaufort,
        showIf: (options) =>
          usesStandardClasses(options) && (options.classMode === 'beaufort' || options.displayUnit === 'bft'),
      })
      .addNumberInput({
        path: 'beaufortMax',
        name: 'Maximum separate Beaufort class',
        description:
          'Optional. For example, 10 shows Bft 8, 9 and 10 separately and groups higher winds into Bft 11+. Leave empty for the full scale through Bft 12.',
        category: [CLASSES],
        settings: { min: 8, max: 12, integer: true, placeholder: 'Full scale' },
        showIf: (options) =>
          usesStandardClasses(options) &&
          options.extendBeaufort &&
          (options.classMode === 'beaufort' || options.displayUnit === 'bft'),
      })
      .addTextInput({
        path: 'customBreaks',
        name: 'Custom breaks',
        description: 'Lower bounds for each class in the display unit, separated by commas. For example: 0,2,5,10,20.',
        category: [CLASSES],
        defaultValue: DEFAULT_OPTIONS.customBreaks,
        showIf: (options) => usesStandardClasses(options) && options.classMode === 'custom',
      })
      .addNumberInput({
        path: 'classStep',
        name: 'Class width',
        description: 'Width of every class, in the display unit.',
        category: [CLASSES],
        defaultValue: DEFAULT_OPTIONS.classStep,
        settings: { min: 0.1, step: 0.5 },
        showIf: (options) => usesStandardClasses(options) && options.classMode === 'equal',
      })
      .addNumberInput({
        path: 'classCount',
        name: 'Number of classes',
        category: [CLASSES],
        defaultValue: DEFAULT_OPTIONS.classCount,
        settings: { min: 1, max: 30, integer: true },
        showIf: (options) => usesStandardClasses(options) && options.classMode === 'equal',
      })
      .addRadio({
        path: 'weighting',
        name: 'Weighting',
        description:
          'Choose Samples to count each observation once, or Time to weight each sample by the time until the next one. Time weighting needs a time field.',
        category: [WEIGHT],
        defaultValue: DEFAULT_OPTIONS.weighting,
        settings: {
          options: [
            { value: 'samples', label: 'Samples' },
            { value: 'time', label: 'Time' },
          ],
        },
      })
      .addNumberInput({
        path: 'maxGap',
        name: 'Max gap (s)',
        description:
          'Longest time that one sample can represent. Leave empty to use 3 times the median sampling interval.',
        category: [WEIGHT],
        settings: { min: 0, placeholder: 'Auto' },
        showIf: (options) => options.weighting === 'time',
      })
      .addRadio({
        path: 'radialMode',
        name: 'Frequency encoding',
        category: [AXIS],
        description:
          'Area makes the coloured area proportional to frequency. Radius uses evenly spaced percentage rings.',
        defaultValue: DEFAULT_OPTIONS.radialMode,
        settings: {
          options: [
            { label: 'Area', value: 'area' },
            { label: 'Radius', value: 'linear' },
          ],
        },
      })
      .addBooleanSwitch({
        path: 'showMeanDirection',
        name: 'Circular mean direction',
        category: [AXIS],
        description: 'Show a dashed bearing for the non-calm circular mean. R measures concentration from 0 to 1.',
        defaultValue: DEFAULT_OPTIONS.showMeanDirection,
      })
      .addNumberInput({
        path: 'radialMax',
        name: 'Radial axis maximum (%)',
        description: 'Leave empty to scale the radial axis automatically.',
        category: [AXIS],
        settings: { min: 0, max: 100, placeholder: 'Auto' },
      })
      .addNumberInput({
        path: 'ringLabelAngle',
        name: 'Ring label angle (°)',
        description:
          'Angle clockwise from north where ring labels are drawn. Leave empty to place them between two compass labels.',
        category: [AXIS],
        settings: { min: 0, max: 360, step: 5, placeholder: 'Auto' },
      })
      .addRadio({
        path: 'compassLabels',
        name: 'Compass labels',
        category: [AXIS],
        defaultValue: DEFAULT_OPTIONS.compassLabels,
        settings: {
          options: [
            { value: 'en', label: 'English (N, E, S, W)' },
            { value: 'de', label: 'German (N, O, S, W)' },
          ],
        },
      })
      .addRadio({
        path: 'legendPlacement',
        name: 'Legend',
        category: [LEGEND],
        defaultValue: DEFAULT_OPTIONS.legendPlacement,
        settings: {
          options: [
            { value: 'right', label: 'Right' },
            { value: 'bottom', label: 'Bottom' },
            { value: 'hidden', label: 'Hidden' },
          ],
        },
      })
      .addBooleanSwitch({
        path: 'showStatistics',
        name: 'Show statistics',
        description: 'Shows mean speed, prevailing direction, minimum and maximum, and the last 10 minutes.',
        category: [LEGEND],
        defaultValue: DEFAULT_OPTIONS.showStatistics,
      })
      .addBooleanSwitch({
        path: 'showNotes',
        name: 'Show notes and warnings',
        description: 'Show data and configuration notes below the legend or below the rose when the legend is hidden.',
        category: [LEGEND],
        defaultValue: DEFAULT_OPTIONS.showNotes,
      })
      .addSelect({
        path: 'palette',
        name: 'Colors',
        description:
          "Color scheme uses the speed field's own continuous gradient. If none is set, it falls back to Blue.",
        category: [LEGEND],
        defaultValue: DEFAULT_OPTIONS.palette,
        settings: {
          options: [
            { value: 'blue', label: 'Blue' },
            { value: 'fieldScheme', label: 'Color scheme' },
            { value: 'custom', label: 'Custom scale' },
            { value: 'speedStops', label: 'Speed colors' },
          ],
        },
      })
      .addRadio({
        path: 'speedColorInterpolation',
        name: 'Color mapping',
        category: [LEGEND],
        defaultValue: DEFAULT_OPTIONS.speedColorInterpolation,
        description:
          'Steps use the configured limits as speed classes, each with a single color. Gradient samples the palette at the lower limit of each speed class.',
        settings: {
          options: [
            { value: 'steps', label: 'Steps' },
            { value: 'gradient', label: 'Gradient' },
          ],
        },
        showIf: (options) => options.palette === 'speedStops',
      })
      .addCustomEditor({
        id: 'speedColors',
        path: 'speedColors',
        name: 'Speed colors',
        category: [LEGEND],
        defaultValue: DEFAULT_OPTIONS.speedColors,
        editor: SpeedColorsEditor,
        description: 'Limits are stored in m/s, so changing the editing unit keeps the same physical limits.',
        showIf: (options) => options.palette === 'speedStops',
      })
      .addCustomEditor({
        id: 'paletteLow',
        editor: SpeedColorValueEditor,
        path: 'paletteLow',
        name: 'Low speed color',
        description: 'Color at the low end of the custom scale.',
        category: [LEGEND],
        defaultValue: DEFAULT_OPTIONS.paletteLow,
        showIf: (options) => options.palette === 'custom',
      })
      .addCustomEditor({
        id: 'paletteHigh',
        editor: SpeedColorValueEditor,
        path: 'paletteHigh',
        name: 'High speed color',
        description: 'Color at the high end of the custom scale.',
        category: [LEGEND],
        defaultValue: DEFAULT_OPTIONS.paletteHigh,
        showIf: (options) => options.palette === 'custom',
      })
  )
  .useFieldConfig({
    disableStandardOptions: [
      FieldConfigProperty.Min,
      FieldConfigProperty.Max,
      FieldConfigProperty.Thresholds,
      FieldConfigProperty.Mappings,
      FieldConfigProperty.Links,
      FieldConfigProperty.NoValue,
      FieldConfigProperty.Filterable,
    ],
  })
  .setMigrationHandler((panel) => migrateOptions(panel.options))
  .setPanelChangeHandler((panel, previousPluginId, previousOptions) =>
    previousPluginId === OPERATO_PLUGIN_ID
      ? { ...migrateOptions(panel.options), ...mapOperatoOptions(previousOptions) }
      : panel.options
  );

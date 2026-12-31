import type { PanelModel } from '@grafana/data';
import { PanelOptionsEditorBuilder, standardEditorsRegistry } from '@grafana/data';
import { plugin } from '../../src/module';
import type { WindRoseOptions } from '../../src/types';
import { OPTIONS_VERSION } from '../../src/types';

const EDITOR_IDS = ['field-name', 'radio', 'select', 'number', 'text', 'boolean', 'color'];

standardEditorsRegistry.setInit(() => EDITOR_IDS.map((id) => ({ id, name: id, editor: () => null }) as never));

function buildItems() {
  const builder = new PanelOptionsEditorBuilder<WindRoseOptions>();
  plugin.getPanelOptionsSupplier()(builder, {} as never);
  return builder.getItems();
}

const panelWith = (options: unknown) => ({ options }) as unknown as PanelModel<WindRoseOptions>;

describe('plugin registration', () => {
  it('registers every option path with a default or documented auto value', () => {
    const paths = buildItems().map((item) => item.path);
    expect(paths).toEqual([
      'timeField',
      'speedField',
      'directionField',
      'gustField',
      'gustDirectionField',
      'gustRose',
      'directionConvention',
      'inputUnit',
      'displayUnit',
      'sectors',
      'calmThreshold',
      'calmDisplay',
      'classMode',
      'extendBeaufort',
      'beaufortMax',
      'customBreaks',
      'classStep',
      'classCount',
      'weighting',
      'maxGap',
      'radialMode',
      'showMeanDirection',
      'radialMax',
      'ringLabelAngle',
      'compassLabels',
      'legendPlacement',
      'showStatistics',
      'showNotes',
      'palette',
      'speedColorInterpolation',
      'speedColors',
      'paletteLow',
      'paletteHigh',
    ]);
  });

  it('offers the allowed sector counts', () => {
    const sectors = buildItems().find((item) => item.path === 'sectors')!;
    expect((sectors.settings as { options: Array<{ value: number }> }).options.map((o) => o.value)).toEqual([
      4, 8, 12, 16, 36,
    ]);
  });

  it.each([
    ['classMode', { palette: 'blue' }, { palette: 'speedStops', speedColorInterpolation: 'steps' }],
    [
      'classMode',
      { palette: 'speedStops', speedColorInterpolation: 'gradient' },
      { palette: 'speedStops', speedColorInterpolation: 'steps' },
    ],
    ['customBreaks', { classMode: 'custom' }, { classMode: 'equal' }],
    ['classStep', { classMode: 'equal' }, { classMode: 'custom' }],
    ['classCount', { classMode: 'equal' }, { classMode: 'beaufort' }],
    ['maxGap', { weighting: 'time' }, { weighting: 'samples' }],
    ['extendBeaufort', { classMode: 'beaufort' }, { classMode: 'custom' }],
    ['extendBeaufort', { classMode: 'custom', displayUnit: 'bft' }, { classMode: 'custom', displayUnit: 'm/s' }],
    ['speedColors', { palette: 'speedStops' }, { palette: 'blue' }],
    ['speedColorInterpolation', { palette: 'speedStops' }, { palette: 'blue' }],
    ['paletteLow', { palette: 'custom' }, { palette: 'blue' }],
    ['paletteHigh', { palette: 'custom' }, { palette: 'fieldScheme' }],
    ['beaufortMax', { extendBeaufort: true, classMode: 'beaufort' }, { extendBeaufort: false, classMode: 'beaufort' }],
    [
      'beaufortMax',
      { extendBeaufort: true, classMode: 'custom', displayUnit: 'bft' },
      { extendBeaufort: true, classMode: 'custom', displayUnit: 'm/s' },
    ],
  ])('shows %p only when relevant', (path, visible, hidden) => {
    const item = buildItems().find((i) => i.path === path)!;
    expect(item.showIf!(visible as WindRoseOptions)).toBe(true);
    expect(item.showIf!(hidden as WindRoseOptions)).toBe(false);
  });
});

describe('plugin handlers', () => {
  it('migrates saved options to the current version', () => {
    const migrated = plugin.onPanelMigration!(panelWith({ sectors: 8, speedField: 'ws' }));
    expect(migrated).toMatchObject({ sectors: 8, speedField: 'ws', optionsVersion: OPTIONS_VERSION });
  });

  it('maps operato options when switching from operato-windrose-panel', () => {
    const result = plugin.onPanelTypeChanged!(
      panelWith({ sectors: 4 }),
      'operato-windrose-panel',
      { petalsPer90Deg: 2, speedBucketsSize: 3, windSpeedUnit: 'kmh' },
      {} as never
    );
    expect(result).toMatchObject({ sectors: 8, classMode: 'equal', classStep: 3, inputUnit: 'km/h' });
  });

  it('keeps the options when switching from another panel', () => {
    const options = { sectors: 4 };
    expect(plugin.onPanelTypeChanged!(panelWith(options), 'timeseries', {}, {} as never)).toBe(options);
  });

  it('never throws for hostile previous options', () => {
    expect(() =>
      plugin.onPanelTypeChanged!(panelWith({}), 'operato-windrose-panel', 'garbage' as never, {} as never)
    ).not.toThrow();
  });
});

it('hides the separate class controls while speed-color limits define the classes', () => {
  for (const path of ['classMode', 'customBreaks', 'classStep', 'classCount', 'extendBeaufort', 'beaufortMax']) {
    const item = buildItems().find((item) => item.path === path)!;
    expect(item.showIf!({ palette: 'speedStops', speedColorInterpolation: 'steps' } as WindRoseOptions)).toBe(false);
  }
});

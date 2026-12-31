import { expect, test } from '@grafana/plugin-e2e';
import type { Locator, Page } from '@playwright/test';
import type { WindRoseOptions } from '../../src/types';

const START = Date.UTC(2026, 11, 1);
const speeds = [2, 4.5, 6.5, 9, 12, 15, 20, 23, 27, 31, 35];
const rows = Array.from({ length: 16 }, (_, sector) =>
  speeds.flatMap((speed, index) =>
    Array.from(
      { length: 1 + Math.floor((12 * (1 + Math.cos(((sector * 22.5 - 225) * Math.PI) / 180))) / (index + 2)) },
      () => [speed, sector * 22.5]
    )
  )
).flat();
const csv = ['time,speed,dir', ...rows.map(([speed, dir], index) => `${START + index * 60000},${speed},${dir}`)].join(
  '\n'
);
const END = START + (rows.length - 1) * 60000;

interface Variant {
  name: string;
  options: Partial<WindRoseOptions>;
  scheme?: string;
  override?: boolean;
  endpoints?: string[] | Record<'dark' | 'light', string[]>;
  count?: number;
  screenshot?: string;
}

const variants: Variant[] = [
  { name: 'Blue', options: { palette: 'blue' } },
  {
    name: 'Physical speed bands',
    options: {
      palette: 'speedStops',
      speedColors: [
        { from: 0, color: '#00aa88' },
        { from: 5, color: '#ffbb22' },
        { from: 20, color: '#bb2255' },
      ],
    },
    endpoints: ['#00aa88', '#bb2255'],
    count: 3,
  },
  {
    name: 'Viridis',
    options: { palette: 'fieldScheme' },
    scheme: 'continuous-viridis',
    endpoints: ['#440154', '#fde725'],
    screenshot: 'viridis',
  },
  {
    name: 'Grafana gradient',
    options: { palette: 'fieldScheme' },
    scheme: 'continuous-GrYlRd',
    endpoints: { dark: ['#73bf69', '#f2495c'], light: ['#56a64b', '#e02f44'] },
  },
  {
    name: 'Speed field override',
    options: { palette: 'fieldScheme' },
    scheme: 'continuous-GrYlRd',
    override: true,
    endpoints: { dark: ['#f2495c', '#73bf69'], light: ['#e02f44', '#56a64b'] },
  },
  {
    name: 'Custom amber scale',
    options: { palette: 'custom', paletteLow: '#f8e6a0', paletteHigh: '#8c2d04' },
    endpoints: ['#f8e6a0', '#8c2d04'],
    screenshot: 'custom',
  },
  { name: 'Unsupported scheme fallback', options: { palette: 'fieldScheme' }, scheme: 'fixed' },
  { name: 'Extended Beaufort', options: { palette: 'blue', extendBeaufort: true }, count: 11 },
];

async function configure(page: Page, uid: string, variant: Variant) {
  await page.route(new RegExp(`/dashboards/(?:uid/)?${uid}(?:/dto)?(?:[?].*)?$`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const options = { inputUnit: 'm/s', displayUnit: 'm/s', ...variant.options };
    const title = `${variant.name} · synthetic observations`;
    const fieldConfig = {
      defaults: { color: { mode: variant.scheme ?? 'thresholds' } },
      overrides: variant.override
        ? [
            {
              matcher: { id: 'byName', options: 'speed' },
              properties: [{ id: 'color', value: { mode: 'continuous-RdYlGr' } }],
            },
            {
              matcher: { id: 'byName', options: 'dir' },
              properties: [{ id: 'color', value: { mode: 'continuous-BlYlRd' } }],
            },
          ]
        : [],
    };
    if (body.spec?.elements) {
      const dashboard = body.spec;
      dashboard.timeSettings = {
        ...dashboard.timeSettings,
        from: new Date(START).toISOString(),
        to: new Date(END).toISOString(),
      };
      const panel = dashboard.elements['panel-1'].spec;
      panel.title = title;
      panel.vizConfig.spec = { options, fieldConfig };
      panel.data.spec.queries[0].spec.query.spec.csvContent = csv;
      dashboard.elements = { 'panel-1': { kind: 'Panel', spec: panel } };
      dashboard.layout = {
        kind: 'GridLayout',
        spec: {
          items: [
            {
              kind: 'GridLayoutItem',
              spec: { x: 0, y: 0, width: 24, height: 20, element: { kind: 'ElementReference', name: 'panel-1' } },
            },
          ],
        },
      };
    } else {
      const dashboard = body.dashboard ?? body.spec;
      dashboard.time = { from: new Date(START).toISOString(), to: new Date(END).toISOString() };
      const panel = dashboard.panels[0];
      panel.title = title;
      panel.gridPos = { x: 0, y: 0, w: 24, h: 20 };
      panel.options = options;
      panel.fieldConfig = fieldConfig;
      panel.targets = [{ ...panel.targets[0], csvContent: csv }];
      dashboard.panels = [panel];
    }
    await route.fulfill({ response, json: body });
  });
}

async function renderedColors(panel: Locator) {
  return panel.evaluate((element) => {
    const context = document.createElement('canvas').getContext('2d')!;
    const normalize = (color: string) => {
      context.fillStyle = color;
      return context.fillStyle.toLowerCase();
    };
    return {
      legend: Array.from(element.querySelectorAll('[data-testid="windrose-legend-row"] td:first-child span'), (node) =>
        normalize(getComputedStyle(node).backgroundColor)
      ),
      segments: Array.from(
        element.querySelectorAll(
          '[data-testid="windrose-sector"] path[fill]:not([fill="transparent"]):not([fill="none"])'
        ),
        (node) => normalize(node.getAttribute('fill')!)
      ),
      tooltip: Array.from(element.querySelectorAll('[data-testid="windrose-tooltip"] span[style]'), (node) =>
        normalize(getComputedStyle(node).backgroundColor)
      ),
    };
  });
}

for (const theme of ['dark', 'light'] as const) {
  for (const variant of variants) {
    test(`${variant.name} keeps rose, legend and tooltip colors consistent in ${theme} theme`, async ({
      page,
      readProvisionedDashboard,
      grafanaVersion,
    }) => {
      test.skip(
        variant.name === 'Viridis' && Number(grafanaVersion.split('.')[0]) < 13,
        'Viridis is checked on Grafana 13; older versions use their registered gradients.'
      );
      await page.setViewportSize({ width: 1440, height: 1000 });
      const dashboard = await readProvisionedDashboard({ fileName: 'windrose.json' });
      await configure(page, dashboard.uid, variant);
      await page.goto(`/d/${dashboard.uid}?theme=${theme}&kiosk&from=${START}&to=${END}`);
      const panel = page.locator('[data-viz-panel-key="panel-1"], [data-panelid="1"]');
      await expect(panel.getByTestId('windrose-legend-row')).toHaveCount(variant.count ?? 7);
      const colors = await renderedColors(panel);
      expect(new Set(colors.legend).size).toBe(variant.count ?? 7);
      expect(new Set(colors.segments)).toEqual(new Set(colors.legend));
      const endpoints = variant.endpoints
        ? Array.isArray(variant.endpoints)
          ? variant.endpoints
          : variant.endpoints[theme]
        : theme === 'dark'
          ? ['#1757ac', '#cce3fd']
          : ['#84b9f3', '#0e3d7e'];
      expect([colors.legend[0], colors.legend.at(-1)]).toEqual(endpoints);
      await panel.getByTestId('windrose-sector').nth(10).focus();
      await expect(panel.getByTestId('windrose-tooltip')).toBeVisible();
      expect((await renderedColors(panel)).tooltip).toEqual(colors.legend);
      await panel.getByTestId('windrose-sector').nth(10).blur();
      if (process.env.WINDROSE_CAPTURE === '1' && variant.screenshot) {
        await page.evaluate(() => document.fonts.ready);
        await page.mouse.move(0, 0);
        await panel.screenshot({ path: `docs/windrose-${variant.screenshot}-${theme}.png`, scale: 'css' });
      }
    });
  }
}

test('updates custom colors and switching palette in the editor without reloading', async ({
  page,
  readProvisionedDashboard,
  gotoPanelEditPage,
  selectors,
}) => {
  await page.setViewportSize({ width: 1920, height: 1200 });
  const dashboard = await readProvisionedDashboard({ fileName: 'windrose.json' });
  await configure(page, dashboard.uid, {
    ...variants[0],
    options: { ...variants[0].options, showStatistics: true, showNotes: true },
  });
  const editor = await gotoPanelEditPage({ dashboard, id: '1' });
  await editor.goto({ queryParams: new URLSearchParams({ from: String(START), to: String(END) }) });
  const group = editor.getCustomOptions('Legend & colors');
  await group.expand();
  await expect(editor.panel.locator.getByTestId('windrose-legend-row')).toHaveCount(7);
  const original = (await renderedColors(editor.panel.locator)).legend;
  await group.getSelect('Colors').selectOption('Custom scale');
  for (const [label, value] of [
    ['Low speed color', '#f8e6a0'],
    ['High speed color', '#8c2d04'],
  ]) {
    const field = editor.getByGrafanaSelector(
      selectors.components.PanelEditor.OptionsPane.fieldLabel(`Legend & colors ${label}`)
    );
    await field.getByRole('textbox').fill(value);
  }
  await expect
    .poll(async () => {
      const colors = (await renderedColors(editor.panel.locator)).legend;
      return [colors[0], colors.at(-1)];
    })
    .toEqual(['#f8e6a0', '#8c2d04']);
  await expect(editor.panel.locator.getByTestId('windrose-summary')).not.toContainText('Invalid');
  await group.getSelect('Colors').selectOption('Blue');
  await expect.poll(async () => (await renderedColors(editor.panel.locator)).legend).toEqual(original);
});

test('edits physical speed colors and presets directly without changing their meaning across units', async ({
  page,
  readProvisionedDashboard,
  gotoPanelEditPage,
}) => {
  await page.setViewportSize({ width: 1920, height: 1300 });
  const dashboard = await readProvisionedDashboard({ fileName: 'windrose.json' });
  await configure(page, dashboard.uid, {
    ...variants[0],
    options: { ...variants[0].options, showStatistics: true, showNotes: true },
  });
  const editor = await gotoPanelEditPage({ dashboard, id: '1' });
  await editor.goto({ queryParams: new URLSearchParams({ from: String(START), to: String(END) }) });
  const group = editor.getCustomOptions('Legend & colors');
  await group.expand();
  await group.getSelect('Colors').selectOption('Speed colors');
  const control = page.getByTestId('speed-colors-editor');
  await expect(control.getByTestId('speed-color-stop')).toHaveCount(13);
  await expect(editor.panel.locator.getByTestId('windrose-legend-row')).toHaveCount(12);
  await control.getByLabel('Color limit unit').selectOption('bft');
  await expect(control.getByLabel('Lower speed limit 9')).toHaveValue('8');
  if (process.env.WINDROSE_CAPTURE === '1') {
    await control.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await control.screenshot({ path: 'docs/speed-colors-editor.png', scale: 'css' });
  }
  const before = await renderedColors(editor.panel.locator);
  await control.getByLabel('Color limit unit').selectOption('km/h');
  await expect(control.getByLabel('Lower speed limit 9')).toHaveValue('61.92');
  expect((await renderedColors(editor.panel.locator)).legend).toEqual(before.legend);
  await control.getByLabel('Lower speed limit 9').fill('72');
  await expect(editor.panel.locator.getByTestId('windrose-legend')).toContainText('20–20.8 m/s');
  await control.getByLabel('Color hex 9').fill('#123456');
  await expect.poll(async () => (await renderedColors(editor.panel.locator)).legend).toContain('#123456');
  await control.getByLabel('Lower speed limit 9').fill('0');
  await expect(control.getByRole('alert')).toContainText('last valid palette');
  await expect(editor.panel.locator.getByTestId('windrose-legend')).toContainText('20–20.8 m/s');
  await control.getByLabel('Color preset').selectOption('gale');
  await control.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(control.getByRole('alert')).toHaveCount(0);
  await expect(editor.panel.locator.getByTestId('windrose-legend-row')).toHaveCount(5);
  await group.getRadioGroup('Color mapping').check('Gradient');
  await expect(editor.panel.locator.getByTestId('windrose-legend-row')).toHaveCount(7);
});

import { expect, test } from '@grafana/plugin-e2e';

const DASHBOARD_FILE = 'windrose.json';
const SECTOR_COUNT = 16;

const PANEL_IDS = {
  normal: '1',
  join: '2',
  calms: '3',
  invalid: '4',
  noData: '5',
  unitFallback: '6',
};

test.describe('wind rose panel', () => {
  test('renders the svg with 16 sectors, legend and summary for a single frame', async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DASHBOARD_FILE });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANEL_IDS.normal });
    const panel = panelEditPage.panel.locator;
    await expect(panel.getByTestId('windrose-svg')).toBeVisible();
    await expect(panel.getByTestId('windrose-sector')).toHaveCount(SECTOR_COUNT);
    await expect(panel.getByTestId('windrose-legend')).toContainText('Bft');
    await expect(panel.getByTestId('windrose-summary')).toContainText('Mean:');
    await expect(panel.getByTestId('windrose-summary')).toContainText('Prevailing: N / E (37.5 % each)');
  });

  test('shows a tooltip on hover and on keyboard focus', async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
    page,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DASHBOARD_FILE });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANEL_IDS.normal });
    const panel = panelEditPage.panel.locator;
    const northSector = panel.getByTestId('windrose-sector').first();
    await northSector.hover();
    await expect(panel.getByTestId('windrose-tooltip')).toContainText('Sector total');
    await expect(panel.getByTestId('windrose-tooltip')).toContainText('37.5 %');
    await page.mouse.move(0, 0);
    await expect(panel.getByTestId('windrose-tooltip')).toHaveCount(0);
    await northSector.focus();
    await expect(panel.getByTestId('windrose-tooltip')).toBeVisible();
  });

  test('joins two queries on a shared key field', async ({ gotoPanelEditPage, readProvisionedDashboard }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DASHBOARD_FILE });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANEL_IDS.join });
    const panel = panelEditPage.panel.locator;
    await expect(panel.getByTestId('windrose-sector')).toHaveCount(SECTOR_COUNT);
    await expect(panel.getByTestId('windrose-summary')).toContainText(/\bmean:?\s+5 m\/s/i);
    await expect(panel.getByTestId('windrose-summary')).toContainText('joined on "h"');
  });

  test('reports calms', async ({ gotoPanelEditPage, readProvisionedDashboard }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DASHBOARD_FILE });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANEL_IDS.calms });
    const panel = panelEditPage.panel.locator;
    await expect(panel.getByTestId('windrose-calm')).toBeVisible();
    await expect(panel.getByTestId('windrose-legend-calm')).toContainText('60 %');
    await expect(panel.getByTestId('windrose-summary')).not.toContainText('Calm (< 0.5 m/s): 60 %');
  });

  test('counts invalid speeds and missing directions', async ({ gotoPanelEditPage, readProvisionedDashboard }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DASHBOARD_FILE });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANEL_IDS.invalid });
    const panel = panelEditPage.panel.locator;
    await expect(panel.getByTestId('windrose-summary')).toContainText('3 samples with invalid speed excluded');
    await expect(panel.getByTestId('windrose-summary')).toContainText('1 sample with no usable direction excluded');
  });

  test('notes the unit fallback when the field has no unit', async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DASHBOARD_FILE });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANEL_IDS.unitFallback });
    const panel = panelEditPage.panel.locator;
    await expect(panel.getByTestId('windrose-svg')).toBeVisible();
    const notes = panel.getByTestId('windrose-notes');
    await expect(notes).toHaveCount(0);
    const group = panelEditPage.getCustomOptions('Legend & colors');
    await group.expand();
    const toggle = group.getSwitch('Show notes and warnings');
    await toggle.check();
    await expect(notes).toContainText('assumes m/s');
    await toggle.uncheck();
    await expect(notes).toHaveCount(0);
  });

  test('shows the no data message from PanelDataErrorView', async ({ gotoPanelEditPage, readProvisionedDashboard }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DASHBOARD_FILE });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANEL_IDS.noData });
    await expect(panelEditPage.panel.locator).toContainText('No data');
    await expect(panelEditPage.panel.locator.getByTestId('windrose-svg')).toHaveCount(0);
  });
});

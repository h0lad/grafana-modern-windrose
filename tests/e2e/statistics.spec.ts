import { expect, test } from '@grafana/plugin-e2e';

test.use({ viewport: { width: 1920, height: 1080 } });

test('shows selected-range extrema and a distinct recent prevailing sector without duplicate metrics', async ({
  gotoPanelEditPage,
  readProvisionedDashboard,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'windrose-statistics.json' });
  const panelEditPage = await gotoPanelEditPage({ dashboard, id: '1' });
  const panel = panelEditPage.panel.locator;
  const summary = panel.getByTestId('windrose-summary');
  await expect(summary).toContainText('Mean: 5 m/s');
  await expect(summary).toContainText('Min: 2 m/s');
  await expect(summary).toContainText('from E (90°)');
  await expect(summary).toContainText('Max: 8 m/s');
  await expect(summary).toContainText('from S (180°)');
  await expect(summary).toContainText('Last 10 min: 5 m/s');
  await expect(summary).toContainText('Most frequent from SW (22.5° sectors)');
  await expect(summary).not.toContainText('valid of');
  await expect(summary).not.toContainText('Calm');
  expect((await summary.innerText()).match(/\bmean\b/gi)).toHaveLength(1);
  await expect(summary.getByRole('row', { name: /^Max:/ })).not.toContainText(/mean/i);
  await expect(panel.getByTestId('windrose-svg')).toHaveCount(1);
  const alignment = await panel.getByRole('table', { name: 'Wind statistics' }).evaluate((table) => ({
    labelLefts: Array.from(table.querySelectorAll('th'), (cell) => cell.getBoundingClientRect().left),
    valueRights: Array.from(
      table.querySelectorAll('[data-testid="windrose-metric-value"]'),
      (cell) => cell.getBoundingClientRect().right
    ),
    values: Array.from(table.querySelectorAll('[data-testid="windrose-metric-value"]'), (cell) => ({
      alignment: getComputedStyle(cell).textAlign,
      digits: getComputedStyle(cell).fontVariantNumeric,
    })),
    details: Array.from(table.querySelectorAll('[data-testid="windrose-metric-detail"]'), (cell) => ({
      left: cell.getBoundingClientRect().left,
      alignment: getComputedStyle(cell).textAlign,
      width: cell.getBoundingClientRect().width,
    })),
    width: table.getBoundingClientRect().width,
  }));
  expect(Math.max(...alignment.labelLefts) - Math.min(...alignment.labelLefts)).toBeLessThan(0.5);
  expect(Math.max(...alignment.valueRights) - Math.min(...alignment.valueRights)).toBeLessThan(0.5);
  expect(alignment.values.every((value) => value.alignment === 'right' && value.digits.includes('tabular-nums'))).toBe(
    true
  );
  expect(alignment.details).toHaveLength(3);
  for (const detail of alignment.details) {
    expect(detail.alignment).toBe('left');
    expect(Math.abs(detail.left - alignment.labelLefts[0])).toBeLessThan(0.5);
    expect(Math.abs(detail.width - alignment.width)).toBeLessThan(0.5);
  }
  const legend = await panel.getByTestId('windrose-legend').evaluate((element) => ({
    height: element.clientHeight,
    contentHeight: element.scrollHeight,
    width: element.clientWidth,
    contentWidth: element.scrollWidth,
  }));
  expect(legend.contentHeight).toBeLessThanOrEqual(legend.height);
  expect(legend.contentWidth).toBeLessThanOrEqual(legend.width);
});

test('keeps statistics off by default and toggles them in the editor', async ({
  gotoPanelEditPage,
  readProvisionedDashboard,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'windrose-layout.json' });
  const editor = await gotoPanelEditPage({ dashboard, id: '1' });
  const panel = editor.panel.locator;
  await expect(panel.getByTestId('windrose-svg')).toBeVisible();
  const footer = panel.getByTestId('windrose-summary');
  await expect(footer).toHaveCount(0);
  const group = editor.getCustomOptions('Legend & colors');
  await group.expand();
  const stats = group.getSwitch('Show statistics');
  await stats.check();
  await expect(footer).toContainText('Mean:');
  await stats.uncheck();
  await expect(footer).toHaveCount(0);
});
